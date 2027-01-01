import { strToU8, unzipSync, zipSync } from 'fflate';
import { expect, test } from 'vitest';
import { ModuloFileError, packModulo, unpackModulo } from './moduloFile';

const document = { type: 'doc', content: [{ type: 'paragraph', text: 'Grüße, ∫x²' }] };

test('a packed file opens to the same document and assets', () => {
  const assets = { 'fig-1.png': new Uint8Array([137, 80, 78, 71]) };
  const opened = unpackModulo(packModulo({ document, assets }));
  expect(opened.document).toEqual(document);
  expect(opened.assets['fig-1.png']).toEqual(assets['fig-1.png']);
});

test('the file is a plain zip with readable JSON', () => {
  const entries = unzipSync(packModulo({ document, assets: {} }));
  const json = JSON.parse(new TextDecoder().decode(entries['document.json']));
  expect(json).toEqual({ format: 'modulo', formatVersion: 1, document });
});

test.each([
  ['a file that is not a zip', strToU8('hello')],
  ['an empty file', new Uint8Array()],
  ['a zip without a document', zipSync({ 'other.txt': strToU8('x') })],
  ['a zip with broken JSON', zipSync({ 'document.json': strToU8('{') })],
  ['a zip with some other JSON', zipSync({ 'document.json': strToU8('{"a":1}') })],
])('rejects %s with a clear error', (_name, bytes) => {
  expect(() => unpackModulo(bytes)).toThrow(ModuloFileError);
});
