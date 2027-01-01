import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { beforeAll, describe, expect, test } from 'vitest';
import { doc, equation, figure, footnote, h, math, n, p, ref, t, table } from '../../schema/build';
import { schema } from '../../schema/schema';
import { DEFAULT_SETTINGS, FONTS, type DocumentSettings } from '../../schema/settings';
import { createEngine, type Engine } from './engine';
import { FONT_FILES } from './fonts';
import { toTypst, type ExportAsset } from './serialize';

const file = (path: string) => new Uint8Array(readFileSync(path));
const require = createRequire(import.meta.url);
const PIXEL = Uint8Array.from(
  atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='),
  (c) => c.charCodeAt(0),
);

const startEngine = (font: DocumentSettings['font']) =>
  createEngine({
    wasm: file(require.resolve('@myriaddreamin/typst-ts-web-compiler/wasm')),
    mitex: file('src/export/typst/mitex/mitex.wasm'),
    fonts: FONT_FILES[font].map((name) => file(`public/fonts/${name}`)),
  });

let engine: Engine;
beforeAll(async () => void (engine = await startEngine('libertinus')));

async function open(data: Uint8Array) {
  const pdf = await getDocument({ data: data.slice(), verbosity: 0 }).promise;
  const pages = [];
  for (let i = 1; i <= pdf.numPages; i++) {
    const page = await pdf.getPage(i);
    const { items } = await page.getTextContent();
    const text = items.map((item) => ('str' in item ? item.str + (item.hasEOL ? '\n' : '') : '')).join('');
    pages.push({ text, view: page.view, links: (await page.getAnnotations()).filter((a) => a.subtype === 'Link') });
  }
  return { pages, text: pages.map((x) => x.text).join('\n'), outline: (await pdf.getOutline()) ?? [], meta: await pdf.getMetadata() };
}

async function exported(body: ReturnType<typeof doc>, settings: Partial<DocumentSettings> = {}, assets: ExportAsset[] = []) {
  const request = toTypst({ body, settings: { ...DEFAULT_SETTINGS, ...settings }, bibliography: '' }, new Map(assets.map((a) => [a.id, a])));
  const result = await engine.typeset(request);
  return { ...(await open(result.pdf)), broken: result.broken, warnings: request.warnings };
}

const flat = (text: string) => text.replace(/\s+/g, ' ');

describe('every element reaches the PDF', () => {
  test('front matter', async () => {
    const { text, meta } = await exported(
      doc(n('title', null, 'On things'), n('subtitle', null, 'A sub'), n('authors', null, 'Ada L.'), n('affiliation', null, 'ETH'), n('abstract', null, p('In short.')), p('x')),
    );
    for (const part of ['On things', 'A sub', 'Ada L.', 'ETH', 'Abstract', 'In short.']) expect(text).toContain(part);
    expect((meta.info as { Title: string }).Title).toBe('On things');
  });

  test('headings with numbers and bookmarks', async () => {
    const { text, outline } = await exported(doc(h(1, 'a', 'One'), h(2, 'b', 'Two'), p('x')));
    expect(flat(text)).toMatch(/1 One .*1\.1 Two/);
    expect(outline[0]!.title).toContain('One');
    expect(outline[0]!.items[0]!.title).toContain('Two');
  });

  test('lists, nested and with a start number', async () => {
    const item = (...c: Parameters<typeof p>) => n('list_item', null, p(...c));
    const { text } = await exported(doc(n('ordered_list', { start: 4 }, item('four'), n('list_item', null, p('five'), n('bullet_list', null, item('inner'))))));
    expect(flat(text)).toMatch(/4\. four 5\. five • inner/);
  });

  test('quote, code, line break and page break', async () => {
    const { pages } = await exported(
      doc(n('quote', null, p('Quoted')), n('code_block', { language: 'python' }, 'if x:\n    y = "#1"'), p('a', n('hard_break', null), 'b'), n('page_break', null), p('last')),
    );
    expect(pages).toHaveLength(2);
    expect(pages[0]!.text).toContain('Quoted');
    expect(pages[0]!.text).toMatch(/if x:\n\s*y = "#1"/);
    expect(pages[0]!.text).toMatch(/a\nb/);
    expect(pages[1]!.text).toContain('last');
  });

  test('every mark, alone and combined', async () => {
    const link = schema.mark('link', { href: 'https://example.org/a?b="c"' });
    const names = ['bold', 'italic', 'underline', 'smallcaps', 'superscript', 'subscript', 'code'];
    const { text, pages } = await exported(doc(p(...names.map((m) => t(`${m} `, m)), t('both ', 'bold', 'italic'), t('site', link))));
    for (const name of [...names, 'both', 'site']) expect(text.toLowerCase()).toContain(name);
    expect(pages[0]!.links.map((l) => l.unsafeUrl ?? l.url)).toEqual(['https://example.org/a?b="c"']);
  });

  test('formulas and equation numbers', async () => {
    const { text, broken } = await exported(doc(p('with ', math('\\alpha+1')), equation('e', 'E = mc^2'), equation('u', 'a=b', false), equation('f', 'c=d')));
    expect(broken).toEqual([]);
    expect(text).toMatch(/\(1\)[^]*\(2\)/);
    expect(text).not.toContain('(3)');
  });

  test('figure and table with captions', async () => {
    const { text } = await exported(
      doc(figure('f', 'img', 'A picture'), table('t', 'Some values', [['Head', 'B'], ['1', '2']])),
      {},
      [{ id: 'img', bytes: PIXEL, type: 'image/png', width: 100, height: 50 }],
    );
    expect(flat(text)).toContain('Figure 1: A picture');
    expect(flat(text)).toContain('Table 1: Some values');
    expect(text).toContain('Head');
  });

  test('footnotes are numbered and sit below the text', async () => {
    const { text } = await exported(doc(p('one', footnote('first ', math('x'))), p('two', footnote('second')), p('end')));
    expect(text.indexOf('end')).toBeLessThan(text.indexOf('first'));
    expect(text.indexOf('first')).toBeLessThan(text.indexOf('second'));
  });

  test('references are right and clickable', async () => {
    const { pages } = await exported(doc(h(1, 'h', 'Intro'), equation('e', 'x'), p(ref('e'), ' and ', ref('h'), ' and ', ref('e', 'number')), h(1, null, 'End')));
    expect(flat(pages[0]!.text).replaceAll('\u00a0', ' ')).toContain('Eq. (1) and Section 1 and (1)');
    expect(pages[0]!.links).toHaveLength(3);
    expect(pages[0]!.links.every((l) => l.dest)).toBe(true);
  });

  test('table of contents links to its headings', async () => {
    const { text, pages } = await exported(doc(n('toc', null), h(1, 'a', 'Start', footnote('In a heading')), h(2, 'b', 'Next'), p('x')));
    expect(text).toContain('Contents');
    expect(pages[0]!.links.length).toBeGreaterThanOrEqual(2);
    expect(text.match(/In a heading/g)).toHaveLength(1);
  });
});

describe('nothing a person writes can break the export', () => {
  const nasty = 'a #b $c$ *d* _e_ `f` \\g "h" <i> @j [k] // l /* m */ = n ~ o -- p \u0007 { } \\u{41} #panic()';

  test('special characters come out as typed', async () => {
    const { text } = await exported(doc(n('title', null, nasty), h(1, 'x', nasty), p(nasty), n('code_block', null, nasty)));
    const visible = nasty.replace('\u0007', '');
    expect(flat(text).split(flat(visible)).length - 1).toBeGreaterThanOrEqual(3);
  });

  test('a formula that cannot be typeset is shown as source and reported', async () => {
    const { text, broken } = await exported(doc(p('ok ', math('x'), ' bad ', math('\\ce{H2O}')), equation('e', '\\nonsense{1}'), equation('g', 'a=b'), p(ref('e'))));
    expect(broken.map((b) => b.latex).sort()).toEqual(['\\ce{H2O}', '\\nonsense{1}']);
    expect(broken[0]!.message).toBeTruthy();
    expect(text).toContain('\\nonsense{1}');
    expect(text).toContain('(2)');
  });

  test('a missing image and a missing reference are marked and reported', async () => {
    const { text, warnings } = await exported(doc(figure('f', 'gone', 'Lost'), p('see ', ref('nope'))));
    expect(text).toContain('??');
    expect(flat(text)).toContain('Figure 1: Lost');
    expect(warnings.map((w) => w.kind).sort()).toEqual(['missing-image', 'missing-reference']);
  });

  test('empty elements', async () => {
    const empty = doc(n('title', null), n('abstract', null, p()), h(1, null), p(), equation(null, ''), n('code_block', null), table(null, '', [['', '']]), p(math('')), n('toc', null));
    await expect(exported(empty)).resolves.toBeTruthy();
  });

  test('a completely empty document is one page', async () => {
    expect((await exported(doc(p()))).pages).toHaveLength(1);
  });
});

describe('document settings', () => {
  const long = doc(n('title', null, 'Running'), ...Array.from({ length: 60 }, () => p('Words that fill a page. '.repeat(20))));

  test('paper size', async () => {
    const size = async (paper: DocumentSettings['paper']) => (await exported(doc(p('x')), { paper })).pages[0]!.view.slice(2).map(Math.round);
    expect(await size('a4')).toEqual([595, 842]);
    expect(await size('us-letter')).toEqual([612, 792]);
  });

  test('header from the second page on, and page numbers', async () => {
    const { pages } = await exported(long);
    expect(pages[1]!.text.toLowerCase()).toContain('running');
    expect(pages[1]!.text).toMatch(/(^|\n)2(\n|$)/);
    const plain = await exported(long, { runningHeader: false, pageNumbers: false });
    expect(plain.pages[1]!.text.toLowerCase()).not.toContain('running');
    expect(plain.pages[1]!.text).not.toMatch(/(^|\n)2(\n|$)/);
  });

  test('language of generated words', async () => {
    const { text } = await exported(doc(n('abstract', null, p('k')), figure('f', '', 'x'), p(ref('f'))), { language: 'de-CH' });
    expect(text).toContain('Zusammenfassung');
    expect(flat(text)).toContain('Abbildung 1: x');
  });

  test.each(Object.keys(FONTS) as DocumentSettings['font'][])('%s is embedded, in every style', async (font) => {
    const own = await startEngine(font);
    const request = toTypst({ body: doc(p('a', t('b', 'bold'), t('c', 'italic'), t('d', 'bold', 'italic'), t('e', 'code'))), settings: { ...DEFAULT_SETTINGS, font }, bibliography: '' }, new Map());
    const { pdf } = await own.typeset(request);
    const names = new TextDecoder('latin1').decode(pdf).match(/\/FontName\s*\/[A-Z]{6}\+[\w-]+/g)!.map((m) => m.split('+')[1]!);
    expect(new Set(names).size).toBe(5);
    expect(names.filter((name) => name.replaceAll('-', '').toLowerCase().startsWith(FONTS[font].name.replaceAll(' ', '').toLowerCase()))).toHaveLength(4);
  });
});
