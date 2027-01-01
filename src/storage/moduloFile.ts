import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { t } from '../i18n';

const DOCUMENT = 'document.json';
const TEXT = 'document.md';
const ASSETS = 'assets/';

export interface ModuloContents {
  document: unknown;
  assets: Record<string, Uint8Array>;
  /** The document in a form that people and other programs can read and change. */
  text?: string;
}

export interface UnpackedModulo extends Omit<ModuloContents, 'text'> {
  /** The readable text, if somebody changed it after the file was written. */
  changedText: string | null;
  /** Names of the parts whose contents are not what was once written. */
  damaged: Set<string>;
}

export class ModuloFileError extends Error {}

/** Editors change line ends and the last line without being asked. */
const sumOf = (text: string) => crc32(strToU8(text.replace(/^\ufeff/, '').replace(/\r\n?/g, '\n').trim()));

/**
 * A `.modulo` file is a zip: the exact document as `document.json`, the same as readable text in `document.md`, and the
 * pictures in `assets/`. The text only counts if it was changed, which its sum in `document.json` tells.
 */
export function packModulo({ document, assets, text }: ModuloContents): Uint8Array<ArrayBuffer> {
  const json = JSON.stringify({ format: 'modulo', formatVersion: 1, ...(text === undefined ? {} : { textSum: sumOf(text) }), document });
  const entries: Record<string, Uint8Array> = { [DOCUMENT]: strToU8(json) };
  if (text !== undefined) entries[TEXT] = strToU8(text);
  for (const [name, bytes] of Object.entries(assets)) entries[ASSETS + name] = bytes;
  return new Uint8Array(zipSync(entries, { level: 9 }));
}

export const withoutFolder = (entries: Record<string, Uint8Array>, folder: string): Record<string, Uint8Array> =>
  folder ? Object.fromEntries(Object.entries(entries).flatMap(([path, data]) => (path.startsWith(folder) ? [[path.slice(folder.length), data]] : []))) : entries;

export function unpackModulo(bytes: Uint8Array, folder = ''): UnpackedModulo {
  let entries: Record<string, Uint8Array>;
  try {
    entries = withoutFolder(unzipSync(bytes), folder);
  } catch {
    throw new ModuloFileError(t('This is not a Modulo file.'));
  }
  const json = entries[DOCUMENT];
  if (!json) throw new ModuloFileError(t('This file has no document inside.'));
  let parsed: unknown;
  try {
    parsed = JSON.parse(strFromU8(json));
  } catch {
    throw new ModuloFileError(t('The document inside this file is damaged.'));
  }
  if (!isModulo(parsed)) throw new ModuloFileError(t('This is not a Modulo file.'));
  const sums = checksums(bytes);
  const damaged = new Set<string>();
  const assets: Record<string, Uint8Array> = {};
  for (const [path, data] of Object.entries(entries)) {
    const name = path.startsWith(ASSETS) ? path.slice(ASSETS.length) : path;
    // A mistake in the readable copy does no harm.
    if (sums.get(folder + path) !== crc32(data) && path !== TEXT) damaged.add(name);
    if (path.startsWith(ASSETS) && name) assets[name] = data;
  }
  const copy = entries[TEXT];
  const text = copy && sums.get(folder + TEXT) === crc32(copy) ? strFromU8(copy) : null;
  const changedText = text !== null && typeof parsed.textSum === 'number' && parsed.textSum !== sumOf(text) ? text : null;
  return { document: parsed.document, assets, damaged, changedText };
}

function isModulo(value: unknown): value is { format: 'modulo'; document: unknown; textSum?: unknown } {
  return typeof value === 'object' && value !== null && 'format' in value && value.format === 'modulo' && 'document' in value;
}

const CRC = Uint32Array.from({ length: 256 }, (_, n) => {
  for (let i = 0; i < 8; i++) n = n & 1 ? (n >>> 1) ^ 0xedb88320 : n >>> 1;
  return n;
});
export function crc32(data: Uint8Array): number {
  let sum = ~0;
  for (const byte of data) sum = (sum >>> 8) ^ CRC[(sum ^ byte) & 255]!;
  return ~sum >>> 0;
}

/** The checksums a zip's table of contents lists. The library that unpacks it doesn't compare them. */
function checksums(zip: Uint8Array): Map<string, number> {
  const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
  const sums = new Map<string, number>();
  let end = zip.length - 22;
  while (end > 0 && view.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0) return sums;
  let at = view.getUint32(end + 16, true);
  for (let i = view.getUint16(end + 10, true); i > 0 && at + 46 <= zip.length; i--) {
    const [name, extra, comment] = [28, 30, 32].map((offset) => view.getUint16(at + offset, true)) as [number, number, number];
    sums.set(strFromU8(zip.subarray(at + 46, at + 46 + name)), view.getUint32(at + 16, true));
    at += 46 + name + extra + comment;
  }
  return sums;
}
