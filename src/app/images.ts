import { IMAGE_TYPES, identify } from '../storage/files';
import { readPng, smallerPng } from '../storage/png';
import type { Store, StoredAsset } from '../storage/store';
import { t } from '../i18n';

/** Enough for 300 dots per inch across an A4 page. Larger photos only make files big and iPads run out of memory. */
const MAX_PIXELS = 2480;
/** Pictures above this size are worth a try as a JPEG. */
const HEAVY = 800_000;

async function decode(blob: Blob): Promise<HTMLImageElement> {
  const url = URL.createObjectURL(blob);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    return image;
  } catch {
    throw new Error(t('This image can’t be read. Try a PNG or JPEG.'));
  } finally {
    URL.revokeObjectURL(url);
  }
}

type Picture = Omit<StoredAsset, 'id'>;

async function redrawn(image: HTMLImageElement, scale: number, type: 'image/png' | 'image/jpeg', quality = 0.9): Promise<Picture> {
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(image.naturalWidth * scale);
  canvas.height = Math.round(image.naturalHeight * scale);
  const context = canvas.getContext('2d');
  if (!context) throw new Error(t('There is not enough memory for this image.'));
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, type, quality));
  if (!blob) throw new Error(t('There is not enough memory for this image.'));
  return { bytes: new Uint8Array(await blob.arrayBuffer()), type: blob.type, width: canvas.width, height: canvas.height };
}

/** A photo in far fewer bytes. Null for drawings, where a JPEG would leave marks around lines and gain little, and for grey pictures, which are often measurements. */
async function smallerPhoto(image: HTMLImageElement, { bytes, type, width }: Picture): Promise<Picture | null> {
  const isOpaque = type === 'image/jpeg' || (type === 'image/png' && readPng(bytes)?.channels === 3);
  if (bytes.length < HEAVY || !isOpaque) return null;
  const photo = await redrawn(image, width / image.naturalWidth, 'image/jpeg', 0.85);
  return photo.bytes.length < bytes.length * (type === 'image/png' ? 0.33 : 0.6) ? photo : null;
}

/** Makes any image the browser can show ready for the document, as small as it can be without looking worse. iPhone photos, for example, become JPEGs. */
export async function importImage(file: Blob): Promise<StoredAsset> {
  const image = await decode(file);
  const { naturalWidth: width, naturalHeight: height } = image;
  const isDrawing = file.type === 'image/svg+xml';
  if ((!width || !height) && !isDrawing) throw new Error(t('This image is empty.'));
  const scale = Math.min(1, MAX_PIXELS / Math.max(width, height, 1));
  const isKept = isDrawing || (Object.hasOwn(IMAGE_TYPES, file.type) && scale === 1);
  let made: Picture = isKept
    ? { bytes: new Uint8Array(await file.arrayBuffer()), type: file.type, width: width || 400, height: height || 300 }
    : await redrawn(image, scale, /^image\/(png|gif|webp)$/.test(file.type) ? 'image/png' : 'image/jpeg');
  if (made.type === 'image/png') made.bytes = await smallerPng(made.bytes);
  made = (await smallerPhoto(image, made)) ?? made;
  return { id: await identify(made.bytes), ...made };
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
