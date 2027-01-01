import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { describe, expect, test } from 'vitest';
import { doc, equation, figure, h, n, p, ref } from '../schema/build';
import { parseDocument, serializeDocument } from '../schema/document';
import { DEFAULT_SETTINGS } from '../schema/settings';
import type { StoredAsset } from '../storage/store';
import { identify, writeDocumentFile } from '../storage/files';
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

describe('the readable text inside a file', async () => {
  const picture = { id: await identify(PNG), type: 'image/png', width: 3, height: 2, bytes: PNG };
  const cells = (...words: string[]) => words.map((word) => n('table_cell', null, p(word)));
  const merged = n('table_figure', { id: 'random9999' }, n('caption', null, 'Merged'), n('table', null, n('table_row', null, n('table_cell', { colspan: 2 }, p('wide'))), n('table_row', null, ...cells('a', 'b'))));
  const given = serializeDocument({
    body: doc(n('title', null, 'Clocks'), h(1, 'abcdef', 'One'), p('The frist word, see ', ref('abcdef'), ' and ', ref('random9999'), '.'), p(), equation('xyz', 'E'), merged, figure('ffff', picture.id, 'A clock'), p('End')),
    settings: DEFAULT_SETTINGS, bibliography: '',
  });
  const file = writeDocumentFile(given, [picture]);
  const changed = (change: (text: string) => string, more: Record<string, Uint8Array> = {}) => {
    const entries = unzipSync(file);
    return zipSync({ ...entries, 'document.md': strToU8(change(strFromU8(entries['document.md']!))), ...more });
  };

  test('can be read', () => {
    expect(strFromU8(unzipSync(file)['document.md']!)).toMatchSnapshot();
  });

  test('doesn’t count while nobody changed it, nor for its line ends', async () => {
    for (const bytes of [file, changed((text) => `\ufeff${text.replace(/\n/g, '\r\n')}\r\n`)]) {
      const opened = await open(bytes);
      expect(opened.saved).toEqual(given);
      expect(opened.notes).toEqual([]);
    }
  });

  test('counts when it was changed, and everything else stays exact', async () => {
    const opened = await open(changed((text) => text.replace('frist', 'first').replace('End', 'End\n\n![New](new.png)'), { 'new.png': PNG }));
    const result = body(opened);
    expect(result.textBetween(0, result.content.size, ' ')).toContain('The first word');
    expect(result.children.find((node) => node.type.name === 'table_figure')!.firstChild!.textContent).toBe('Merged');
    expect(result.children.find((node) => node.type.name === 'table_figure')!.lastChild!.firstChild!.firstChild!.attrs.colspan).toBe(2);
    expect(figures(opened)).toEqual([picture.id, opened.assets[1]!.id]);
    expect(opened.notes).toEqual([expect.stringMatching(/changed outside/)]);
    const targets: unknown[] = [];
    result.descendants((node) => void (node.type.name === 'cross_ref' && targets.push(node.attrs.target)));
    expect(targets).toEqual([result.child(1).attrs.id, result.children.find((node) => node.type.name === 'table_figure')!.attrs.id]);
  });

  test('says so when merged cells are lost', async () => {
    const opened = await open(changed((text) => text.replace('wide', 'wider')));
    expect(opened.notes).toContainEqual(expect.stringMatching(/no longer merged/));
  });
});

describe('a changed text leaves everything else exact', () => {
  /** What becomes of a document after one change in its readable text. */
  const edit = async (nodes: Parameters<typeof doc>, change: [string, string], { bibliography = '', folder = '' } = {}) => {
    const file = writeDocumentFile(serializeDocument({ body: doc(...nodes), settings: DEFAULT_SETTINGS, bibliography }), []);
    const entries = unzipSync(file);
    const text = strFromU8(entries['document.md']!);
    expect(text).toContain(change[0]);
    const all = { ...entries, 'document.md': strToU8(text.replace(...change)) };
    const opened = await open(zipSync(Object.fromEntries(Object.entries(all).map(([name, data]) => [folder + name, data]))));
    return { body: body(opened), notes: opened.notes };
  };
  const indented = (text: string) => n('paragraph', { indent: true }, text);
  const wide = n('table_figure', { id: 'random9999' }, n('caption', null, 'Merged'), n('table', null, n('table_row', null, n('table_cell', { colspan: 2 }, p('wide'))), n('table_row', null, n('table_cell', null, p('a')), n('table_cell', null, p('b')))));
  const colspan = (found: ReturnType<typeof body>) => found.children.find((node) => node.type.name === 'table_figure')!.lastChild!.firstChild!.firstChild!.attrs.colspan as number;
  const SOURCE = '@book{a, author={Ann Arm}, title={T}, year={2001}}';

  test.each<[string, Parameters<typeof doc>, string?]>([
    ['an empty title', [n('title', null)]],
    ['empty lines below the title', [n('title', null, 'T'), n('subtitle', null), n('authors', null), n('abstract', null, p())]],
    ['an empty quote', [n('title', null, 'T'), n('quote', null, p())]],
    ['sources without a list of them', [n('title', null, 'T')], SOURCE],
    ['a section called Abstract', [n('title', null, 'T'), h(1, 'aaaa', 'Abstract'), p('Not one.')]],
    ['a section called References', [n('title', null, 'T'), h(1, 'aaaa', 'References')], SOURCE],
    ['a list of sources before other text', [n('title', null, 'T'), n('bibliography', null), p('After it')], SOURCE],
  ])('next to %s', async (_name, start, bibliography = '') => {
    const nodes = [...start, indented('first'), wide, p('ZZZ')] as Parameters<typeof doc>;
    const { body: result, notes } = await edit(nodes, ['ZZZ', 'YYY'], { bibliography });
    expect(result.children.find((node) => node.textContent === 'first')!.attrs.indent).toBe(true);
    expect(colspan(result)).toBe(2);
    expect(notes).toHaveLength(1);
    const kinds = (found: readonly { type: { name: string }; textContent: string }[]) => found.map((node) => `${node.type.name}: ${node.textContent}`);
    expect(kinds(result.children)).toEqual(kinds(nodes as never[]).filter((kind) => !/^(quote|subtitle|authors|abstract): $/.test(kind) || /^(subtitle|authors|abstract)/.test(kind)).map((kind) => kind.replace('ZZZ', 'YYY')));
  });

  test('of two that are the same, each keeps its own look', async () => {
    const { body: result } = await edit([n('title', null, 'T'), indented('Ditto.'), p('middle'), p('Ditto.'), p('ZZZ')], ['ZZZ', 'YYY']);
    expect(result.children.filter((node) => node.textContent === 'Ditto.').map((node) => node.attrs.indent)).toEqual([true, null]);
  });

  test('without a title, the first section stays one', async () => {
    const { body: result } = await edit([n('title', null), h(1, 'aaaa', 'Introduction'), h(2, 'bbbb', 'Sub'), p('ZZZ')], ['ZZZ', 'YYY']);
    expect(result.children.map((node) => `${node.type.name}${node.attrs.level ?? ''}: ${node.textContent}`)).toEqual(['title: ', 'heading1: Introduction', 'heading2: Sub', 'paragraph: YYY']);
  });

  test('a list of sources that somebody takes out is gone', async () => {
    const { body: result } = await edit([n('title', null, 'T'), p('ZZZ'), n('bibliography', null), p('End')], ['[references]\n\n', '']);
    expect(result.children.map((node) => node.type.name)).toEqual(['title', 'paragraph', 'paragraph']);
  });

  test('also in a file that was unpacked and packed again with its folder', async () => {
    const { body: result, notes } = await edit([n('title', null, 'T'), indented('first'), p('ZZZ')], ['ZZZ', 'ZZZ'], { folder: 'Paper/' });
    expect(result.child(1).attrs.indent).toBe(true);
    expect(notes).toEqual([]);
    const changed = await edit([n('title', null, 'T'), indented('first'), p('ZZZ')], ['ZZZ', 'YYY'], { folder: 'Paper/' });
    expect(changed.body.child(1).attrs.indent).toBe(true);
    expect(changed.body.textContent).toContain('YYY');
  });
});
