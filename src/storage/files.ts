import { parseDocument, serializeDocument, type SavedDocument } from '../schema/document';
import { packModulo, unpackModulo } from './moduloFile';
import type { StoredAsset } from './store';

export const IMAGE_TYPES: Record<string, string> = {
  'image/png': 'png', 'image/jpeg': 'jpg', 'image/gif': 'gif', 'image/webp': 'webp', 'image/svg+xml': 'svg',
};

export function writeDocumentFile(saved: SavedDocument, assets: StoredAsset[]): Uint8Array<ArrayBuffer> {
  const entries = assets.map(({ bytes: _bytes, ...rest }) => ({ ...rest, file: `${rest.id}.${IMAGE_TYPES[rest.type] ?? 'bin'}` }));
  return packModulo({
    document: { ...saved, assets: entries },
    assets: Object.fromEntries(assets.map((asset, i) => [entries[i]!.file, asset.bytes])),
  });
}

function isEntry(value: unknown): value is { id: string; type: string; width: number; height: number; file: string } {
  if (typeof value !== 'object' || value === null) return false;
  const { id, type, width, height, file } = value as Record<string, unknown>;
  return typeof id === 'string' && typeof type === 'string' && type in IMAGE_TYPES && typeof file === 'string' &&
    Number.isFinite(width) && Number.isFinite(height);
}

/** Reads and fully checks a `.modulo` file. Throws an error with a message for people. */
export function readDocumentFile(bytes: Uint8Array): { saved: SavedDocument; assets: StoredAsset[] } {
  const { document, assets } = unpackModulo(bytes);
  const saved = serializeDocument(parseDocument(document));
  const listed = (document as { assets?: unknown }).assets;
  const found = (Array.isArray(listed) ? listed : []).flatMap((entry: unknown) => {
    const data = isEntry(entry) ? assets[entry.file] : undefined;
    return isEntry(entry) && data ? [{ id: entry.id, bytes: data, type: entry.type, width: entry.width, height: entry.height }] : [];
  });
  return { saved, assets: found };
}

export function fileName(title: string, extension: string): string {
  const clean = title.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80).trim();
  return `${clean.replace(/^\.+/, '') || 'Untitled'}.${extension}`;
}
