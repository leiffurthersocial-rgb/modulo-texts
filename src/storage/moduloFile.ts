import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';

const DOCUMENT = 'document.json';
const ASSETS = 'assets/';

export interface ModuloContents {
  document: unknown;
  assets: Record<string, Uint8Array>;
}

export class ModuloFileError extends Error {}

/** A `.modulo` file is a zip: `document.json` plus an `assets/` folder. */
export function packModulo({ document, assets }: ModuloContents): Uint8Array<ArrayBuffer> {
  const json = JSON.stringify({ format: 'modulo', formatVersion: 1, document }, null, 2);
  const entries: Record<string, Uint8Array> = { [DOCUMENT]: strToU8(json) };
  for (const [name, bytes] of Object.entries(assets)) entries[ASSETS + name] = bytes;
  return new Uint8Array(zipSync(entries));
}

export function unpackModulo(bytes: Uint8Array): ModuloContents {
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
  const assets: Record<string, Uint8Array> = {};
  for (const [path, data] of Object.entries(entries)) {
    if (path.startsWith(ASSETS) && path !== ASSETS) assets[path.slice(ASSETS.length)] = data;
  }
  return { document: parsed.document, assets };
}

function isModulo(value: unknown): value is { format: 'modulo'; document: unknown } {
  return typeof value === 'object' && value !== null && 'format' in value && value.format === 'modulo' && 'document' in value;
}
