import { expect, test } from 'vitest';
import { doc, figure, p } from '../schema/build';
import { serializeDocument } from '../schema/document';
import { DEFAULT_SETTINGS } from '../schema/settings';
import { fileName, readDocumentFile, writeDocumentFile } from './files';
import { packModulo } from './moduloFile';

const saved = serializeDocument({ body: doc(p('hi'), figure('f', 'abc', 'cap')), settings: DEFAULT_SETTINGS, bibliography: '@x' });
const asset = { id: 'abc', bytes: new Uint8Array([1, 2, 3]), type: 'image/png', width: 4, height: 5 };

test('a document with its images survives a round trip through a file', () => {
  const result = readDocumentFile(writeDocumentFile(saved, [asset]));
  expect(result.saved).toEqual(saved);
  expect(result.assets).toEqual([asset]);
});

test('a file with a damaged document is refused before anything is stored', () => {
  expect(() => readDocumentFile(packModulo({ document: { body: { type: 'doc' }, schemaVersion: 1 }, assets: {} }))).toThrow(/damaged/);
});

test('an image without a usable description is skipped, not fatal', () => {
  const bytes = packModulo({ document: { ...saved, assets: [{ id: 'abc', type: 'text/html', width: 1, height: 1, file: 'x' }, null] }, assets: { x: asset.bytes } });
  expect(readDocumentFile(bytes).assets).toEqual([]);
});

test('file names are safe on every system', () => {
  expect(fileName('A/B: what? "x"', 'pdf')).toBe('A B what x.pdf');
  expect(fileName('  ', 'modulo')).toBe('Untitled.modulo');
  expect(fileName('x'.repeat(300), 'pdf').length).toBeLessThan(100);
});
