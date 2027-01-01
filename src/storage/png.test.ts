import { zlibSync } from 'fflate';
import { expect, test } from 'vitest';
import { crc32 } from './moduloFile';
import { readPng, smallerPng } from './png';

const number = (value: number) => [value >>> 24, (value >>> 16) & 255, (value >>> 8) & 255, value & 255];
const chunk = (type: string, data: number[]) => {
  const body = [...new TextEncoder().encode(type), ...data];
  return [...number(data.length), ...body, ...number(crc32(Uint8Array.from(body)))];
};
/** A PNG without any effort to be small. Kind 2 is colour, 6 colour with alpha, 0 grey. */
function png(width: number, height: number, kind: 0 | 2 | 6, pixel: (x: number, y: number) => number[], extra: number[] = [], bits = 8): Uint8Array {
  const rows = Array.from({ length: height }, (_, y) => [0, ...Array.from({ length: width }, (_, x) => pixel(x, y)).flat()]).flat();
  return Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10, ...chunk('IHDR', [...number(width), ...number(height), bits, kind, 0, 0, 0]), ...extra, ...chunk('IDAT', [...zlibSync(Uint8Array.from(rows), { level: 0 })]), ...chunk('IEND', [])]);
}
/** Every pixel as red, green, blue and alpha. */
function colours(bytes: Uint8Array): number[] {
  const { pixels, channels } = readPng(bytes)!;
  return Array.from({ length: pixels.length / channels }, (_, i) => {
    const at = pixels.subarray(i * channels, (i + 1) * channels);
    return channels < 3 ? [at[0]!, at[0]!, at[0]!, at[1] ?? 255] : [at[0]!, at[1]!, at[2]!, at[3] ?? 255];
  }).flat();
}

test.each([
  ['few colours', png(60, 40, 2, (x, y) => (x > y ? [255, 255, 255] : [200, 0, x % 3]))],
  ['a smooth picture', png(64, 48, 2, (x, y) => [x * 4, y * 5, (x * y) % 256])],
  ['a useless alpha channel', png(64, 48, 6, (x, y) => [x * 4, y * 5, (x + y) * 2, 255])],
  ['real transparency', png(64, 48, 6, (x, y) => [x * 4, y * 5, 7, x * 3])],
  ['only grey', png(64, 48, 2, (x, y) => [x + y, x + y, x + y])],
  ['one pixel', png(1, 1, 6, () => [1, 2, 3, 4])],
])('%s: fewer bytes, the same pixels', async (_name, given) => {
  const made = await smallerPng(given);
  expect(colours(made)).toEqual(colours(given));
  if (given.length > 500) expect(made.length).toBeLessThan(given.length / 2);
  // And what it wrote can be read and written again.
  expect(colours(await smallerPng(made))).toEqual(colours(given));
});

test('the place a picture was taken is left out, and what its colours mean is kept', async () => {
  const given = png(40, 40, 2, (x, y) => [x, y, 0], [...chunk('gAMA', number(45455)), ...chunk('tEXt', [...new TextEncoder().encode('Comment\0Zurich')])]);
  const made = String.fromCharCode(...await smallerPng(given));
  expect(made).toContain('gAMA');
  expect(made).not.toContain('Zurich');
});

test('anything unusual stays as it is', async () => {
  const deep = png(4, 4, 2, () => [1, 1, 2, 2, 3, 3], [], 16);
  for (const bytes of [deep, Uint8Array.from([1, 2, 3]), png(40, 40, 2, () => [1, 2, 3]).slice(0, 300)]) expect(await smallerPng(bytes)).toBe(bytes);
});
