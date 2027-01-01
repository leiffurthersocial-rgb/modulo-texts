import { toText, withReadableNames } from '../export/text';
import { parseDocument, serializeDocument, type ModuloDocument, type SavedDocument } from '../schema/document';
import { packModulo, unpackModulo } from './moduloFile';
import type { StoredAsset } from './store';

export const IMAGE_TYPES: Record<string, string> = {
  'image/png': 'png', 'image/jpeg': 'jpg', 'image/gif': 'gif', 'image/webp': 'webp', 'image/svg+xml': 'svg',
};

/** The document as text, with the pictures at the places they have in the file. */
export function readableText(document: ModuloDocument, files: ReadonlyMap<string, string>): string {
  const paths = new Map([...files].map(([id, file]) => [id, `assets/${file}`]));
  return toText({ ...document, body: withReadableNames(document.body) }, paths);
}

export function writeDocumentFile(saved: SavedDocument, assets: StoredAsset[]): Uint8Array<ArrayBuffer> {
  const document = parseDocument(saved);
  const order: string[] = [];
  document.body.descendants((node) => void (node.type.name === 'figure' && order.push(String(node.attrs.asset))));
  const places = [...new Set(order)];
  const entries = assets.map(({ bytes: _bytes, ...rest }) => {
    const place = places.indexOf(rest.id) + 1;
    return { ...rest, file: `${place ? `figure-${place}` : rest.id}.${IMAGE_TYPES[rest.type] ?? 'bin'}` };
  });
  return packModulo({
    document: { ...saved, assets: entries },
    text: readableText(document, new Map(entries.map(({ id, file }) => [id, file]))),
    assets: Object.fromEntries(assets.map((asset, i) => [entries[i]!.file, asset.bytes])),
  });
}

function isEntry(value: unknown): value is { id: string; type: string; width: number; height: number; file: string } {
  if (typeof value !== 'object' || value === null) return false;
  const { id, type, width, height, file } = value as Record<string, unknown>;
  return typeof id === 'string' && typeof type === 'string' && Object.hasOwn(IMAGE_TYPES, type) && typeof file === 'string' &&
    Number.isFinite(width) && Number.isFinite(height);
}

/** An image's id is made from its contents. */
export async function identify(bytes: Uint8Array): Promise<string> {
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes as Uint8Array<ArrayBuffer>));
  return Array.from(hash.slice(0, 16), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

/**
 * Reads and fully checks a `.modulo` file. Throws an error with a message for people. `damaged` means that it
 * can be read but isn't what was once written, so the text may contain mistakes. `folder` is where
 * in the zip everything is, if not at the top.
 */
export async function readDocumentFile(bytes: Uint8Array, folder = ''): Promise<{ saved: SavedDocument; assets: StoredAsset[]; damaged: boolean; changedText: string | null; files: Map<string, string> }> {
  const { document, assets, damaged, changedText } = unpackModulo(bytes, folder);
  const saved = serializeDocument(parseDocument(document));
  const listed = (document as { assets?: unknown }).assets;
  const found: StoredAsset[] = [];
  const files = new Map<string, string>();
  const renamed = new Map<string, string>();
  for (const entry of (Array.isArray(listed) ? listed : []) as unknown[]) {
    if (!isEntry(entry) || !Object.hasOwn(assets, entry.file) || damaged.has(entry.file)) continue;
    const data = assets[entry.file]!;
    // Somebody may have replaced the image inside the file. Then it is a different image.
    const id = await identify(data);
    if (id !== entry.id) renamed.set(entry.id, id);
    files.set(id, entry.file);
    found.push({ id, bytes: data, type: entry.type, width: entry.width, height: entry.height });
  }
  if (renamed.size) saved.body = rename(saved.body, renamed);
  return { saved, assets: found, damaged: damaged.size > 0, changedText, files };
}

const rename = (body: unknown, names: Map<string, string>): unknown =>
  JSON.parse(JSON.stringify(body), (key, value: unknown) => (key === 'asset' && typeof value === 'string' ? (names.get(value) ?? value) : value));

export function fileName(title: string, extension: string): string {
  const clean = title.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80).trim();
  return `${clean.replace(/^\.+/, '') || 'Untitled'}.${extension}`;
}
