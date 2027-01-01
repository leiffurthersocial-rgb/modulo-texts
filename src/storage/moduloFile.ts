import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';

const DOCUMENT = 'document.json';
const ASSETS = 'assets/';

export interface ModuloContents {
  document: unknown;
  assets: Record<string, Uint8Array>;
}

export interface UnpackedModulo extends ModuloContents {
  /** Names of the parts whose contents are not what was once written. */
  damaged: Set<string>;
}

export class ModuloFileError extends Error {}

/** A `.modulo` file is a zip: `document.json` plus an `assets/` folder. */
export function packModulo({ document, assets }: ModuloContents): Uint8Array<ArrayBuffer> {
  const json = JSON.stringify({ format: 'modulo', formatVersion: 1, document }, null, 2);
  const entries: Record<string, Uint8Array> = { [DOCUMENT]: strToU8(json) };
  for (const [name, bytes] of Object.entries(assets)) entries[ASSETS + name] = bytes;
  return new Uint8Array(zipSync(entries));
}

export function unpackModulo(bytes: Uint8Array): UnpackedModulo {
  let entries: Record<string, Uint8Array>;
  try {
    entries = unzipSync(bytes);
  } catch {
    throw new ModuloFileError('This is not a Modulo file.');
  }
  const json = entries[DOCUMENT];
  if (!json) throw new ModuloFileError('This file has no document inside.');
  let parsed: unknown;
  try {
    parsed = JSON.parse(strFromU8(json));
  } catch {
    throw new ModuloFileError('The document inside this file is damaged.');
  }
  if (!isModulo(parsed)) throw new ModuloFileError('This is not a Modulo file.');
  const sums = checksums(bytes);
  const damaged = new Set<string>();
  const assets: Record<string, Uint8Array> = {};
  for (const [path, data] of Object.entries(entries)) {
    const name = path.startsWith(ASSETS) ? path.slice(ASSETS.length) : path;
    if (sums.get(path) !== crc32(data)) damaged.add(name);
    if (path.startsWith(ASSETS) && name) assets[name] = data;
  }
  return { document: parsed.document, assets, damaged };
}

function isModulo(value: unknown): value is { format: 'modulo'; document: unknown } {
  return typeof value === 'object' && value !== null && 'format' in value && value.format === 'modulo' && 'document' in value;
}

const CRC = Uint32Array.from({ length: 256 }, (_, n) => {
  for (let i = 0; i < 8; i++) n = n & 1 ? (n >>> 1) ^ 0xedb88320 : n >>> 1;
  return n;
});
function crc32(data: Uint8Array): number {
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
