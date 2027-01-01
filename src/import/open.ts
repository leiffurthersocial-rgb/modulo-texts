import { strFromU8, unzipSync } from 'fflate';
import { Fragment, type Node } from 'prosemirror-model';
import { withReadableNames } from '../export/text';
import { parseDocument, plainText, serializeDocument, type ModuloDocument, type SavedDocument } from '../schema/document';
import { readableText, readDocumentFile } from '../storage/files';
import { ModuloFileError } from '../storage/moduloFile';
import type { StoredAsset } from '../storage/store';
import { t } from '../i18n';

export interface OpenedFile {
  saved: SavedDocument;
  assets: StoredAsset[];
  /** The file isn't what was once written. */
  damaged: boolean;
  /** What to look at, in words for people. */
  notes: string[];
}

/** Makes a picture ready for the document. Given from outside, as only a browser can do it. */
type PictureReader = (file: Blob) => Promise<StoredAsset>;

const TYPES: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml' };
const notModulo = () => t('This is not a Modulo file. Files that end in .modulo, .md, .tex or .txt can be opened. For a Word document, select everything in Word, copy it, and paste it into a new document here.');

/**
 * Opens every kind of file the app reads: its own, the text form written by hand or by an AI assistant, and a zip
 * of such a text with its pictures.
 */
export async function openFile(bytes: Uint8Array, readPicture: PictureReader): Promise<OpenedFile> {
  if (bytes[0] === 0x50 && bytes[1] === 0x4b) {
    const entries = unzipped(bytes);
    if (entries['document.json']) {
      const { saved, assets, damaged, changedText, files } = await readDocumentFile(bytes);
      if (changedText === null) return { saved, assets, damaged, notes: [] };
      return openChanged(changedText, parseDocument(saved), { assets, files, damaged, entries }, readPicture);
    }
    const texts = Object.keys(entries).filter((path) => /\.(md|txt|modulo)$/i.test(path) && !/(^|\/)(__MACOSX|\.)/.test(path));
    const main = texts.find((path) => /(^|\/)document\.\w+$/i.test(path)) ?? texts[0];
    if (!main) throw new ModuloFileError(notModulo());
    return openText(strFromU8(entries[main]!), readPicture, entries, main.slice(0, main.lastIndexOf('/') + 1));
  }
  let text: string;
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    throw new ModuloFileError(notModulo());
  }
  if (!text.trim() || text.includes('\u0000')) throw new ModuloFileError(text.trim() ? notModulo() : t('This file is empty.'));
  return openText(text, readPicture);
}

function unzipped(bytes: Uint8Array): Record<string, Uint8Array> {
  try {
    return unzipSync(bytes);
  } catch {
    throw new ModuloFileError(t('This file is damaged and can’t be opened.'));
  }
}

interface Contents {
  assets: StoredAsset[];
  /** Where every picture is in the file. */
  files: Map<string, string>;
  damaged: boolean;
  entries: Record<string, Uint8Array>;
}

/**
 * Somebody changed the readable text inside a file. What they didn't touch is taken from the exact document, as the
 * text can't say everything: that cells are merged, for example.
 */
async function openChanged(text: string, original: ModuloDocument, { assets, files, damaged, entries }: Contents, readPicture: PictureReader): Promise<OpenedFile> {
  const { readText } = await import('./text');
  const ids = new Map([...files].map(([id, file]) => [`assets/${file}`, id]));
  /** With the pictures of the file in place. */
  const read = (source: string) => {
    const { document, pictures, notes } = readText(source);
    const known = new Map([...pictures].flatMap(([temporary, path]) => (ids.has(path) ? [[temporary, ids.get(path)!] as const] : [])));
    return { notes, pictures, known, document };
  };
  const exact = withReadableNames(original.body).children.filter((node) => node.type.name !== 'paragraph' || plainText(node).trim());
  const before = read(readableText(original, files));
  const after = read(text);
  const key = (node: Node, known: ReadonlyMap<string, string>) => JSON.stringify(node.type.name === 'figure' ? node.type.create({ ...node.attrs, asset: known.get(String(node.attrs.asset)) ?? node.attrs.asset }, node.content) : node);
  const was = before.document.body.children;
  const isAligned = was.length === exact.length && was.every((node, i) => node.type === exact[i]!.type);
  const exactly = new Map(isAligned ? was.map((node, i) => [key(node, before.known), exact[i]!]) : []);
  const used = new Set<Node>();
  const blocks = after.document.body.children.map((node) => {
    const same = exactly.get(key(node, after.known));
    if (same) used.add(same);
    return same ?? node;
  });
  const notes = [t('The text inside this file was changed outside Modulo Texts. You see the changed version.'), ...after.notes.filter((note) => !before.notes.includes(note))];
  const hasMerged = (node: Node) => {
    let any = false;
    node.descendants((cell) => void (any ||= Number(cell.attrs.colspan) > 1 || Number(cell.attrs.rowspan) > 1));
    return any;
  };
  if (exact.some((node) => !used.has(node) && node.type.name === 'table_figure' && hasMerged(node))) notes.push(t('A table with merged cells was changed too. Its cells are no longer merged.'));

  const found = new Map(after.known);
  const added: StoredAsset[] = [];
  for (const [temporary, path] of after.pictures) {
    if (found.has(temporary)) continue;
    const asset = await pictureFrom(path, entries, '', readPicture, notes);
    if (asset) {
      added.push(asset);
      found.set(temporary, asset.id);
    }
  }
  const made = withPictures(original.body.copy(Fragment.fromArray(blocks)), found);
  made.check();
  return { saved: serializeDocument({ ...after.document, body: made }), assets: [...assets, ...added], damaged, notes };
}

async function pictureFrom(path: string, files: Record<string, Uint8Array>, folder: string, readPicture: PictureReader, notes: string[]): Promise<StoredAsset | null> {
  const blob = pictureAt(path, files, folder);
  try {
    if (blob) return await readPicture(blob);
  } catch {
    // Said below.
  }
  notes.push(t(blob ? 'The picture “{name}” can’t be read.' : 'The picture “{name}” isn’t in the file. Tap its frame to add it.', { name: short(path) }));
  return null;
}

export async function openText(text: string, readPicture: PictureReader, files: Record<string, Uint8Array> = {}, folder = ''): Promise<OpenedFile> {
  // The contents of document.json without the zip around them.
  if (/^\s*\{\s*"/.test(text)) {
    let value: unknown;
    try {
      value = JSON.parse(text);
    } catch {
      throw new ModuloFileError(t('This file is damaged and can’t be opened.'));
    }
    const inner = typeof value === 'object' && value !== null && 'document' in value ? value.document : value;
    return { saved: serializeDocument(parseDocument(inner)), assets: [], damaged: false, notes: [] };
  }

  const [{ readText }, { latexToText }] = await Promise.all([import('./text'), import('./latex')]);
  const { document, pictures, notes } = readText(/\\documentclass|\\begin\{document\}/.test(text) ? latexToText(text) : text);
  const assets: StoredAsset[] = [];
  const found = new Map<string, string>();
  for (const [temporary, path] of pictures) {
    const asset = await pictureFrom(path, files, folder, readPicture, notes);
    if (!asset) continue;
    assets.push(asset);
    found.set(temporary, asset.id);
  }
  return { saved: serializeDocument({ ...document, body: withPictures(document.body, found) }), assets, damaged: false, notes };
}

const short = (path: string) => (path.length > 60 ? `${path.slice(0, 59)}…` : path);

function pictureAt(path: string, files: Record<string, Uint8Array>, folder: string): Blob | null {
  const inline = /^data:(image\/[\w+.-]+);base64,([\s\S]+)$/.exec(path);
  if (inline) {
    try {
      return new Blob([Uint8Array.from(atob(inline[2]!.replace(/\s/g, '')), (c) => c.charCodeAt(0))], { type: inline[1]! });
    } catch {
      return null;
    }
  }
  const clean = path.replace(/^(\.?\/)+/, '');
  const bytes = [folder + clean, clean].map((name) => (Object.hasOwn(files, name) ? files[name] : undefined)).find(Boolean);
  const type = TYPES[/\.(\w+)$/.exec(clean)?.[1]?.toLowerCase() ?? ''];
  return bytes && type ? new Blob([bytes as Uint8Array<ArrayBuffer>], { type }) : null;
}

/** Puts the real pictures in the place of the temporary names. Ones that weren't found leave a frame to fill. */
function withPictures(body: Node, found: ReadonlyMap<string, string>): Node {
  let content = body.content;
  body.forEach((node, _offset, index) => {
    if (node.type.name !== 'figure') return;
    content = content.replaceChild(index, node.type.create({ ...node.attrs, asset: found.get(String(node.attrs.asset)) ?? (/^picture-\d+$/.test(String(node.attrs.asset)) ? '' : node.attrs.asset) }, node.content));
  });
  return body.copy(content);
}
