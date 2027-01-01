import { strToU8, zipSync } from 'fflate';
import { describe, expect, test } from 'vitest';
import { doc, n, p } from '../schema/build';
import { parseDocument, serializeDocument } from '../schema/document';
import { DEFAULT_SETTINGS } from '../schema/settings';
import type { StoredAsset } from '../storage/store';
import { openFile } from './open';

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2, 3]);
let count = 0;
const readPicture = async (file: Blob): Promise<StoredAsset> => {
  if (file.size < 5) throw new Error('unreadable');
  return { id: `asset${++count}`, type: file.type, width: 300, height: 200, bytes: new Uint8Array(await file.arrayBuffer()) } as unknown as StoredAsset;
};
const open = (data: string | Uint8Array) => openFile(typeof data === 'string' ? strToU8(data) : data, readPicture);
const body = (opened: { saved: Parameters<typeof parseDocument>[0] }) => parseDocument(opened.saved).body;
const figures = (opened: Awaited<ReturnType<typeof open>>) => {
  const all: string[] = [];
  body(opened).descendants((node) => void (node.type.name === 'figure' && all.push(String(node.attrs.asset))));
  return all;
};

describe('opening a file', () => {
  test('the text form', async () => {
    const opened = await open('---\nmodulo: 1\ntitle: Clocks\n---\n\n# One\n\nText with $x^2$.\n');
    expect(body(opened).firstChild!.textContent).toBe('Clocks');
    expect(opened.notes).toEqual([]);
  });

  test('with a byte order mark and Windows line ends', async () => {
    const opened = await open('\ufeff---\r\nmodulo: 1\r\ntitle: Clocks\r\n---\r\n\r\nText\r\n');
    expect(body(opened).firstChild!.textContent).toBe('Clocks');
  });

  test('a zip of a text and its pictures', async () => {
    const text = '---\nmodulo: 1\ntitle: T\n---\n\n![One](images/a.png){#fig-a}\n\n![Two](./b.jpg)\n\n![Gone](c.png)\n\n![Bad](bad.png)\n';
    const opened = await open(zipSync({ 'paper/document.md': strToU8(text), 'paper/images/a.png': PNG, 'b.jpg': PNG, 'paper/bad.png': PNG.slice(0, 2), '__MACOSX/x.md': strToU8('no') }));
    expect(opened.assets.map((a) => a.type)).toEqual(['image/png', 'image/jpeg']);
    expect(figures(opened)).toEqual([opened.assets[0]!.id, opened.assets[1]!.id, '', '']);
    expect(opened.notes).toEqual([expect.stringMatching(/“c\.png” isn’t in the file/), expect.stringMatching(/“bad\.png” can’t be read/)]);
  });

  test('a picture inside the text', async () => {
    const opened = await open(`![A](data:image/png;base64,${btoa(String.fromCharCode(...PNG))})\n`);
    expect(figures(opened)).toEqual([opened.assets[0]!.id]);
  });

  test('a document as plain JSON', async () => {
    const saved = serializeDocument({ body: doc(n('title', null, 'J'), p('x')), settings: DEFAULT_SETTINGS, bibliography: '' });
    for (const value of [saved, { format: 'modulo', document: saved }]) expect((await open(JSON.stringify(value))).saved).toEqual(saved);
  });

  test.each<[string, string | Uint8Array, RegExp]>([
    ['a picture', PNG, /not a Modulo file/],
    ['an empty file', '', /empty/],
    ['a zip with something else', zipSync({ 'a.png': PNG }), /not a Modulo file/],
    ['a cut zip', zipSync({ 'document.md': strToU8('x') }).slice(0, 30), /damaged/],
    ['cut JSON', '{"format": "modulo", ', /damaged/],
  ])('%s is refused in plain words', async (_name, data, message) => {
    await expect(open(data)).rejects.toThrow(message);
  });

  test('names that exist on every object are not taken for files', async () => {
    expect((await open(zipSync({ 'a.md': strToU8('![A](constructor)') }))).assets).toEqual([]);
  });

  test('figures keep their caption and name', async () => {
    const opened = await open(zipSync({ 'a.md': strToU8('![Cap](a.png){#fig-a}'), 'a.png': PNG }));
    expect(body(opened).textContent).toContain('Cap');
  });
});
