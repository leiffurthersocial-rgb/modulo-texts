import { IMAGE_TYPES } from '../storage/files';
import type { Store, StoredAsset } from '../storage/store';

/** Enough for 300 dots per inch across an A4 page. Larger photos only make files big and iPads run out of memory. */
const MAX_PIXELS = 2480;
const KEEP_BELOW = 4 * 1024 * 1024;

async function identify(bytes: Uint8Array): Promise<string> {
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes as Uint8Array<ArrayBuffer>));
  return Array.from(hash.slice(0, 16), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

async function decode(blob: Blob): Promise<HTMLImageElement> {
  const url = URL.createObjectURL(blob);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    return image;
  } catch {
    throw new Error('This image can’t be read. Try a PNG or JPEG.');
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Makes any image the browser can show ready for the document. iPhone photos, for example, become JPEGs. */
export async function importImage(file: Blob): Promise<StoredAsset> {
  const image = await decode(file);
  const { naturalWidth: width, naturalHeight: height } = image;
  if (!width || !height) {
    if (file.type !== 'image/svg+xml') throw new Error('This image is empty.');
  }
  const scale = Math.min(1, MAX_PIXELS / Math.max(width, height, 1));
  const fits = scale === 1 && file.size <= KEEP_BELOW;
  if (file.type === 'image/svg+xml' || (file.type in IMAGE_TYPES && fits)) {
    const bytes = new Uint8Array(await file.arrayBuffer());
    return { id: await identify(bytes), bytes, type: file.type, width: width || 400, height: height || 300 };
  }
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(width * scale);
  canvas.height = Math.round(height * scale);
  const context = canvas.getContext('2d');
  if (!context) throw new Error('There is not enough memory for this image.');
  const type = file.type === 'image/png' || file.type === 'image/gif' || file.type === 'image/webp' ? 'image/png' : 'image/jpeg';
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, type, 0.9));
  if (!blob) throw new Error('There is not enough memory for this image.');
  const bytes = new Uint8Array(await blob.arrayBuffer());
  return { id: await identify(bytes), bytes, type: blob.type, width: canvas.width, height: canvas.height };
}

/** Hands out addresses for stored images and releases them together when the document closes. */
export class ImageCache {
  private readonly urls = new Map<string, Promise<string | null>>();
  constructor(private readonly store: Store) {}

  url = (id: string): Promise<string | null> => {
    let url = this.urls.get(id);
    if (!url) {
      url = this.store.assets([id]).then((found) => {
        const asset = found.get(id);
        // Not remembered, so that an image restored later is found.
        if (!asset) this.urls.delete(id);
        return asset ? URL.createObjectURL(new Blob([asset.bytes as Uint8Array<ArrayBuffer>], { type: asset.type })) : null;
      });
      this.urls.set(id, url);
    }
    return url;
  };

  dispose(): void {
    for (const url of this.urls.values()) void url.then((value) => value && URL.revokeObjectURL(value));
    this.urls.clear();
  }
}
