import { unzlibSync, zlib } from 'fflate';
import { crc32 } from './moduloFile';

const SIGNATURE = [137, 80, 78, 71, 13, 10, 26, 10];
/** Parts that change how the colours or the size look. Everything else, such as the place a photo was taken, is left out. */
const KEPT = new Set(['gAMA', 'cHRM', 'sRGB', 'iCCP', 'cICP', 'pHYs']);

interface Raster {
  width: number;
  height: number;
  /** Bytes per pixel: grey, grey with alpha, colour, colour with alpha. */
  channels: 1 | 2 | 3 | 4;
  pixels: Uint8Array;
  extra: { type: string; data: Uint8Array }[];
}

const paeth = (a: number, b: number, c: number) => {
  const [pa, pb, pc] = [Math.abs(b - c), Math.abs(a - c), Math.abs(a + b - 2 * c)];
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
};

/** Reads the usual kinds of PNG. Null for the others, which then stay as they are. */
export function readPng(bytes: Uint8Array): Raster | null {
  if (!SIGNATURE.every((byte, i) => bytes[i] === byte)) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const data: Uint8Array[] = [];
  const extra: Raster['extra'] = [];
  let [width, height, kind] = [0, 0, -1];
  let [palette, alpha]: (Uint8Array | null)[] = [null, null];
  for (let at = 8; at + 12 <= bytes.length; ) {
    const length = view.getUint32(at);
    const type = String.fromCharCode(...bytes.subarray(at + 4, at + 8));
    const content = bytes.subarray(at + 8, at + 8 + length);
    if (type === 'IHDR') {
      [width, height, kind] = [view.getUint32(at + 8), view.getUint32(at + 12), bytes[at + 17]!];
      if (bytes[at + 16] !== 8 || bytes[at + 20] !== 0) return null;
    } else if (type === 'IDAT') data.push(content);
    else if (type === 'PLTE') palette = content;
    else if (type === 'tRNS') alpha = content;
    else if (type === 'acTL') return null;
    else if (KEPT.has(type)) extra.push({ type, data: content });
    at += 12 + length;
  }
  const size = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[kind];
  // Transparency that is given as one colour is too rare to bother.
  if (!size || !width || !height || (alpha && kind !== 3) || (kind === 3 && !palette)) return null;
  const packed = new Uint8Array(data.reduce((sum, part) => sum + part.length, 0));
  data.reduce((at, part) => (packed.set(part, at), at + part.length), 0);
  const raw = unzlibSync(packed);
  const row = width * size;
  if (raw.length !== (row + 1) * height) return null;
  const pixels = new Uint8Array(row * height);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (row + 1)]!;
    const from = y * (row + 1) + 1;
    const to = y * row;
    for (let x = 0; x < row; x++) {
      const a = x >= size ? pixels[to + x - size]! : 0;
      const b = y ? pixels[to + x - row]! : 0;
      const c = x >= size && y ? pixels[to + x - row - size]! : 0;
      pixels[to + x] = raw[from + x]! + [0, a, b, (a + b) >> 1, filter === 4 ? paeth(a, b, c) : 0][filter]!;
    }
  }
  if (kind !== 3) return { width, height, channels: size as Raster['channels'], pixels, extra };
  const channels = alpha ? 4 : 3;
  const full = new Uint8Array(width * height * channels);
  for (let i = 0; i < pixels.length; i++) {
    const index = pixels[i]!;
    for (let k = 0; k < 3; k++) full[i * channels + k] = palette![index * 3 + k] ?? 0;
    if (alpha) full[i * 4 + 3] = alpha[index] ?? 255;
  }
  return { width, height, channels, pixels: full, extra };
}

/** Leaves out channels that say nothing: alpha where nothing is transparent, colour where everything is grey. */
function withoutEmptyChannels({ channels, pixels, ...rest }: Raster): Raster {
  const count = pixels.length / channels;
  const hasAlpha = channels === 2 || channels === 4;
  const colours = channels > 2 ? 3 : 1;
  let [opaque, grey] = [hasAlpha, colours === 3];
  for (let i = 0; i < count && (opaque || grey); i++) {
    const at = i * channels;
    if (opaque && pixels[at + channels - 1] !== 255) opaque = false;
    if (grey && (pixels[at] !== pixels[at + 1] || pixels[at] !== pixels[at + 2])) grey = false;
  }
  if (!opaque && !grey) return { channels, pixels, ...rest };
  const kept = [...Array<unknown>(grey ? 1 : colours).keys(), ...(hasAlpha && !opaque ? [channels - 1] : [])];
  const out = new Uint8Array(count * kept.length);
  for (let i = 0; i < count; i++) for (let k = 0; k < kept.length; k++) out[i * kept.length + k] = pixels[i * channels + kept[k]!]!;
  return { channels: kept.length as Raster['channels'], pixels: out, ...rest };
}

/** The colours and one byte per pixel, if there are few enough. Null for photos and the like. */
function indexed({ channels, pixels }: Raster): { palette: number[]; alpha: number[]; data: Uint8Array } | null {
  const seen = new Map<number, number>();
  const data = new Uint8Array(pixels.length / channels);
  let [last, lastIndex] = [-1, 0];
  for (let i = 0; i < data.length; i++) {
    const at = i * channels;
    const grey = channels < 3;
    const colour = (pixels[at]! << 16) | (pixels[at + (grey ? 0 : 1)]! << 8) | pixels[at + (grey ? 0 : 2)]!;
    const value = colour * 256 + (channels % 2 ? 255 : pixels[at + channels - 1]!);
    if (value !== last) {
      let index = seen.get(value);
      if (index === undefined) {
        if (seen.size === 256) return null;
        seen.set(value, (index = seen.size));
      }
      [last, lastIndex] = [value, index];
    }
    data[i] = lastIndex;
  }
  const values = [...seen.keys()];
  return { data, palette: values.flatMap((v) => [Math.floor(v / 2 ** 24) & 255, Math.floor(v / 2 ** 16) & 255, Math.floor(v / 256) & 255]), alpha: values.map((v) => v % 256) };
}

/** Every line with the filter that leaves the smallest numbers. */
function filtered(pixels: Uint8Array, row: number, size: number, plain: boolean): Uint8Array {
  const height = pixels.length / row;
  const out = new Uint8Array(pixels.length + height);
  const tries = [0, 1, 2, 3, 4].map(() => new Uint8Array(row));
  for (let y = 0; y < height; y++) {
    const from = y * row;
    const to = y * (row + 1);
    if (plain) {
      out.set(pixels.subarray(from, from + row), to + 1);
      continue;
    }
    const sums = [0, 0, 0, 0, 0];
    for (let x = 0; x < row; x++) {
      const value = pixels[from + x]!;
      const a = x >= size ? pixels[from + x - size]! : 0;
      const b = y ? pixels[from + x - row]! : 0;
      const c = x >= size && y ? pixels[from + x - row - size]! : 0;
      for (let f = 0; f < 5; f++) {
        const rest = (value - (f === 0 ? 0 : f === 1 ? a : f === 2 ? b : f === 3 ? (a + b) >> 1 : paeth(a, b, c))) & 255;
        tries[f]![x] = rest;
        sums[f]! += rest < 128 ? rest : 256 - rest;
      }
    }
    const best = sums.indexOf(Math.min(...sums));
    out[to] = best;
    out.set(tries[best]!, to + 1);
  }
  return out;
}

function chunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(data.length + 12);
  const view = new DataView(out.buffer);
  view.setUint32(0, data.length);
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
  out.set(data, 8);
  view.setUint32(data.length + 8, crc32(out.subarray(4, data.length + 8)));
  return out;
}

const packed = (data: Uint8Array) => new Promise<Uint8Array>((done, fail) => zlib(data, { level: 9 }, (error, result) => (error ? fail(error) : done(result))));

/** The same picture in fewer bytes, pixel for pixel. Gives back what it got if there is nothing to win. */
export async function smallerPng(bytes: Uint8Array): Promise<Uint8Array> {
  try {
    const read = readPng(bytes);
    if (!read) return bytes;
    const raster = withoutEmptyChannels(read);
    const few = indexed(raster);
    const { width, height, channels, extra } = raster;
    const header = new Uint8Array(13);
    const view = new DataView(header.buffer);
    view.setUint32(0, width);
    view.setUint32(4, height);
    header.set([8, few ? 3 : { 1: 0, 2: 4, 3: 2, 4: 6 }[channels]], 8);
    const size = few ? 1 : channels;
    const parts = [
      Uint8Array.from(SIGNATURE), chunk('IHDR', header),
      // A colour profile for colours doesn't fit a picture that became grey.
      ...extra.filter(({ type }) => type !== 'iCCP' || few || channels > 2 === read.channels > 2).map(({ type, data }) => chunk(type, data)),
      ...(few ? [chunk('PLTE', Uint8Array.from(few.palette)), ...(few.alpha.some((value) => value < 255) ? [chunk('tRNS', Uint8Array.from(few.alpha))] : [])] : []),
      chunk('IDAT', await packed(filtered(few ? few.data : raster.pixels, width * size, size, few !== null))), chunk('IEND', new Uint8Array()),
    ];
    const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
    parts.reduce((at, part) => (out.set(part, at), at + part.length), 0);
    return out.length < bytes.length ? out : bytes;
  } catch {
    return bytes;
  }
}
