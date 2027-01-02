import { expect, test } from 'vitest';
import { doc, figure, p } from '../schema/build';
import { serializeDocument } from '../schema/document';
import { DEFAULT_SETTINGS } from '../schema/settings';
import { fileName, identify, readDocumentFile, writeDocumentFile } from './files';
import { packModulo } from './moduloFile';

const BYTES = new Uint8Array([1, 2, 3]);
const asset = { id: await identify(BYTES), bytes: BYTES, type: 'image/png', width: 4, height: 5 };
const saved = serializeDocument({ body: doc(p('hi'), figure('f', asset.id, 'cap')), settings: DEFAULT_SETTINGS, bibliography: '@x' });

test('a document with its images survives a round trip through a file', async () => {
  const result = await readDocumentFile(writeDocumentFile(saved, [asset]));
  expect(result.saved).toEqual(saved);
  expect(result.assets).toEqual([asset]);
  expect(result.damaged).toBe(false);
});

test('a file with a damaged document is refused before anything is stored', async () => {
  await expect(readDocumentFile(packModulo({ document: { body: { type: 'doc' }, schemaVersion: 1 }, assets: {} }))).rejects.toThrow(/damaged/);
});

test('an image without a usable description is skipped, not fatal', async () => {
  const bytes = packModulo({ document: { ...saved, assets: [{ id: 'abc', type: 'text/html', width: 1, height: 1, file: 'x' }, { id: 'abc', type: 'toString', width: 1, height: 1, file: 'x' }, { id: 'abc', type: 'image/png', width: 1, height: 1, file: 'constructor' }, null] }, assets: { x: asset.bytes } });
  expect((await readDocumentFile(bytes)).assets).toEqual([]);
});

test('a damaged file says so, and a damaged image is left out', async () => {
  const noise = crypto.getRandomValues(new Uint8Array(4000));
  const big = { ...asset, id: await identify(noise), bytes: noise };
  const good = writeDocumentFile({ ...saved, body: doc(p('hi'), figure('f', big.id, 'cap')).toJSON() }, [big]);
  const inImage = good.slice();
  inImage[good.length - 1500]! ^= 1;
  const result = await readDocumentFile(inImage);
  expect(result.damaged).toBe(true);
  expect(result.assets).toEqual([]);
  const whole = JSON.stringify((await readDocumentFile(good)).saved);
  let noticed = 0;
  for (let at = 60; at < 160; at++) {
    const broken = good.slice();
    broken[at]! ^= 4;
    // Now and then a changed byte unpacks to the very same text. Then nothing is damaged.
    noticed += await readDocumentFile(broken).then((read) => Number(read.damaged || JSON.stringify(read.saved) === whole), () => 1);
  }
  expect(noticed).toBe(100);
});

test('an image someone replaced inside the file becomes a new image', async () => {
  const other = new Uint8Array([7, 7]);
  const result = await readDocumentFile(writeDocumentFile(saved, [{ ...asset, bytes: other }]));
  const id = await identify(other);
  expect(result.assets[0]!.id).toBe(id);
  expect(JSON.stringify(result.saved.body)).toContain(id);
  expect(JSON.stringify(result.saved.body)).not.toContain(asset.id);
});

test('file names are safe on every system', () => {
  expect(fileName('A/B: what? "x"', 'pdf')).toBe('A B what x.pdf');
  expect(fileName('  ', 'modulo')).toBe('Untitled.modulo');
  expect(fileName('x'.repeat(300), 'pdf').length).toBeLessThan(100);
});
