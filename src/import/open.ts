import { strFromU8, unzipSync } from 'fflate';
import { Fragment, type Node } from 'prosemirror-model';
import { withReadableNames } from '../export/text';
import { parseDocument, plainText, serializeDocument, type ModuloDocument, type SavedDocument } from '../schema/document';
import { readableText, readDocumentFile } from '../storage/files';
import { ModuloFileError, withoutFolder } from '../storage/moduloFile';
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
    const packed = unzipped(bytes);
    const folder = folderOf(packed);
    const entries = withoutFolder(packed, folder);
    if (entries['document.json']) {
      const { saved, assets, damaged, changedText, files } = await readDocumentFile(bytes, folder);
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

/** Whoever unpacks a file and packs its folder again has everything one level deeper. */
function folderOf(entries: Record<string, Uint8Array>): string {
  const places = Object.keys(entries).filter((path) => /(^|\/)document\.json$/.test(path) && !/(^|\/)(__MACOSX|\.)/.test(path));
  return places.length === 1 ? places[0]!.slice(0, -'document.json'.length) : '';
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
  const exact = withReadableNames(original.body).children;
  const before = read(readableText(original, files));
  const after = read(text);
  const key = (node: Node, known: ReadonlyMap<string, string>) => JSON.stringify(node.type.name === 'figure' ? node.type.create({ ...node.attrs, asset: known.get(String(node.attrs.asset)) ?? node.attrs.asset }, node.content) : node);
  // The text form leaves out or turns into something else a few things, such as an empty title. So what was read from
  // it is laid beside the exact document first, and then beside what the text says now.
  const was = before.document.body.children;
  const now = after.document.body.children;
  const kind = (node: Node) => `${node.type.name} ${plainText(node).replace(/\s+/g, '')}${String(node.attrs.latex ?? '')}`;
  const exactAt = align(exact.map(kind), was.map(kind), (i, j) => exact[i]!.type === was[j]!.type);
  const keys = was.map((node) => key(node, before.known));
  const nowKeys = now.map((node) => key(node, after.known));
  const wasAt = align(keys, nowKeys);
  // What stands somewhere else now is still the same.
  const places = new Map<string, number[]>();
  const taken = new Set(wasAt);
  keys.forEach((each, i) => !taken.has(i) && places.set(each, [...(places.get(each) ?? []), i]));
  const used = new Set<Node>();
  const blocks = now.flatMap((node, i) => {
    const at = wasAt[i]! >= 0 ? wasAt[i]! : (places.get(nowKeys[i]!)?.shift() ?? -1);
    const same = at >= 0 ? exact[exactAt[at]!] : undefined;
    if (same) used.add(same);
    // Reading a text adds a list of sources. Here there was none on purpose.
    return same ?? (at >= 0 && node.type.name === 'bibliography' ? [] : node);
  });
  // The lines at the start that are still to be filled in.
  const order = ['title', 'subtitle', 'authors', 'affiliation', 'abstract'];
  const isMissing = (node: Node) => order.includes(node.type.name) && !plainText(node).trim() && !blocks.some((other) => other.type === node.type);
  const rank = (node: Node) => (order.indexOf(node.type.name) + order.length + 1) % (order.length + 1);
  const front = [...blocks.filter((node) => order.includes(node.type.name)), ...exact.filter(isMissing)].sort((a, b) => rank(a) - rank(b));
  blocks.splice(0, blocks.length, ...front, ...blocks.filter((node) => !order.includes(node.type.name)));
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

/**
 * For each of the new ones, which of the old ones it is, or -1. Both keep their order. Between two that are the same,
 * as many others as before are taken for changed ones if `fits` says so.
 */
function align(old: readonly string[], fresh: readonly string[], fits?: (i: number, j: number) => boolean): number[] {
  const found = fresh.map(() => -1);
  let start = 0;
  while (start < old.length && start < fresh.length && old[start] === fresh[start]) found[start] = start++;
  let [end, freshEnd] = [old.length, fresh.length];
  while (end > start && freshEnd > start && old[end - 1] === fresh[freshEnd - 1]) found[--freshEnd] = --end;
  // The longest row of the same ones, from behind.
  const width = freshEnd - start + 1;
  const longest = new Uint32Array((end - start + 1) * width);
  for (let i = end - start - 1; i >= 0; i--) {
    for (let j = width - 2; j >= 0; j--) {
      longest[i * width + j] = old[start + i] === fresh[start + j] ? longest[(i + 1) * width + j + 1]! + 1 : Math.max(longest[(i + 1) * width + j]!, longest[i * width + j + 1]!);
    }
  }
  for (let i = 0, j = 0; i < end - start && j < width - 1; ) {
    if (old[start + i] === fresh[start + j]) found[start + j++] = start + i++;
    else if (longest[(i + 1) * width + j]! >= longest[i * width + j + 1]!) i++;
    else j++;
  }
  if (!fits) return found;
  for (let j = 0, last = -1; j < fresh.length; j++) {
    if (found[j]! >= 0) { last = found[j]!; continue; }
    let to = j;
    while (to < fresh.length && found[to]! < 0) to++;
    const next = to < fresh.length ? found[to]! : old.length;
    if (next - last - 1 === to - j && Array.from({ length: to - j }, (_, n) => n).every((n) => fits(last + 1 + n, j + n))) for (let n = 0; n < to - j; n++) found[j + n] = last + 1 + n;
    j = to - 1;
  }
  return found;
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
  const lost: string[] = [];
  const { document, pictures, notes: others } = readText(/\\documentclass|\\begin\{document\}/.test(text) ? latexToText(text, (note) => lost.push(note)) : text);
  const notes = [...lost, ...others];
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
