import { strFromU8, unzipSync } from 'fflate';
import type { Node } from 'prosemirror-model';
import { parseDocument, serializeDocument, type SavedDocument } from '../schema/document';
import { readDocumentFile } from '../storage/files';
import { ModuloFileError } from '../storage/moduloFile';
import type { StoredAsset } from '../storage/store';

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
const NOT_MODULO = 'This is not a Modulo file. Files that end in .modulo, .md or .txt can be opened.';

/**
 * Opens every kind of file the app reads: its own, the text form written by hand or by an AI assistant, and a zip
 * of such a text with its pictures.
 */
export async function openFile(bytes: Uint8Array, readPicture: PictureReader): Promise<OpenedFile> {
  if (bytes[0] === 0x50 && bytes[1] === 0x4b) {
    const entries = unzipped(bytes);
    if (entries['document.json']) return { ...(await readDocumentFile(bytes)), notes: [] };
    const texts = Object.keys(entries).filter((path) => /\.(md|txt|modulo)$/i.test(path) && !/(^|\/)(__MACOSX|\.)/.test(path));
    const main = texts.find((path) => /(^|\/)document\.\w+$/i.test(path)) ?? texts[0];
    if (!main) throw new ModuloFileError(NOT_MODULO);
    return openText(strFromU8(entries[main]!), readPicture, entries, main.slice(0, main.lastIndexOf('/') + 1));
  }
  let text: string;
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    throw new ModuloFileError(NOT_MODULO);
  }
  if (!text.trim() || text.includes('\u0000')) throw new ModuloFileError(text.trim() ? NOT_MODULO : 'This file is empty.');
  return openText(text, readPicture);
}

function unzipped(bytes: Uint8Array): Record<string, Uint8Array> {
  try {
    return unzipSync(bytes);
  } catch {
    throw new ModuloFileError('This file is damaged and can’t be opened.');
  }
}

export async function openText(text: string, readPicture: PictureReader, files: Record<string, Uint8Array> = {}, folder = ''): Promise<OpenedFile> {
  // The contents of document.json without the zip around them.
  if (/^\s*\{\s*"/.test(text)) {
    let value: unknown;
    try {
      value = JSON.parse(text);
    } catch {
      throw new ModuloFileError('This file is damaged and can’t be opened.');
    }
    const inner = typeof value === 'object' && value !== null && 'document' in value ? value.document : value;
    return { saved: serializeDocument(parseDocument(inner)), assets: [], damaged: false, notes: [] };
  }

  const { readText } = await import('./text');
  const { document, pictures, notes } = readText(text);
  const assets: StoredAsset[] = [];
  const found = new Map<string, string>();
  for (const [temporary, path] of pictures) {
    const blob = pictureAt(path, files, folder);
    try {
      if (!blob) throw new Error('missing');
      const asset = await readPicture(blob);
      assets.push(asset);
      found.set(temporary, asset.id);
    } catch {
      notes.push(blob ? `The picture “${short(path)}” can’t be read.` : `The picture “${short(path)}” isn’t in the file. Tap its frame to add it.`);
    }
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
    content = content.replaceChild(index, node.type.create({ ...node.attrs, asset: found.get(String(node.attrs.asset)) ?? '' }, node.content));
  });
  return body.copy(content);
}
