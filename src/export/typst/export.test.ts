import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { beforeAll, describe, expect, test } from 'vitest';
import { doc, equation, figure, footnote, h, math, n, p, ref, t, table } from '../../schema/build';
import { schema } from '../../schema/schema';
import { DEFAULT_SETTINGS, FONTS, FORMATS, type Format, type DocumentSettings } from '../../schema/settings';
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
    const at = new Map(items.flatMap((item) => ('str' in item ? [[item.str, Number(item.transform[4])] as const] : [])));
    pages.push({ text, at, view: page.view, links: (await page.getAnnotations()).filter((a) => a.subtype === 'Link') });
  }
  return { pages, text: pages.map((x) => x.text).join('\n'), outline: (await pdf.getOutline()) ?? [], meta: await pdf.getMetadata() };
}

async function exported(body: ReturnType<typeof doc>, settings: Partial<DocumentSettings> = {}, assets: ExportAsset[] = []) {
  const request = toTypst({ body, settings: { ...DEFAULT_SETTINGS, ...settings }, bibliography: '' }, new Map(assets.map((a) => [a.id, a])));
  const result = await engine.typeset(request);
  return { ...(await open(result.pdf)), broken: result.broken, badImages: result.badImages, missing: result.missing, warnings: request.warnings };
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
    expect(flat(text)).toContain('Figure 1. A picture');
    expect(flat(text)).toContain('Table 1. Some values');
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
    const { text, warnings } = await exported(doc(p('ok ', math('x'), ' bad ', math('\\ce{H2O}')), equation('e', '\\nonsense{1}'), equation('g', 'a=b'), p(ref('e'))));
    expect(warnings).toEqual([{ kind: 'formula', detail: '\\ce{H2O}' }, { kind: 'formula', detail: '\\nonsense{1}' }]);
    expect(text).toContain('\\nonsense{1}');
    expect(text).toContain('(2)');
  });

  test('a formula that only the PDF engine refuses is found and shown as source', async () => {
    const request = toTypst({ body: doc(p('one ', math('x'), ' two ', math('y')), equation('e', 'z')), settings: DEFAULT_SETTINGS, bibliography: '' }, new Map());
    request.formulas[1]!.source = 'nothing.like.this';
    const { broken, pdf } = await engine.typeset(request);
    expect(broken).toEqual([{ latex: 'y', message: expect.any(String) }]);
    expect((await open(pdf)).text).toMatch(/one .* two y/s);
  });

  test('a damaged picture leaves a frame, and the rest is printed', async () => {
    const asset = (id: string, bytes: Uint8Array) => ({ id, bytes, type: 'image/png', width: 100, height: 50 });
    const { text, badImages } = await exported(doc(figure('f', 'bad', 'Broken'), figure('g', 'good', 'Fine')), {}, [asset('bad', PIXEL.slice(0, 20)), asset('good', PIXEL)]);
    expect(badImages).toBe(1);
    expect(flat(text)).toMatch(/Image not found .*Figure 1\. Broken .*Figure 2\. Fine/);
  });

  test('characters no font has are reported', async () => {
    const { missing } = await exported(doc(p('Grüße e\u0301 – “x” ≈ 漢 😀', math('\\alpha\\text{字}'))));
    expect(missing).toEqual(['漢', '😀', '字']);
  });

  test('a missing image and a missing reference are marked and reported', async () => {
    const { text, warnings } = await exported(doc(figure('f', 'gone', 'Lost'), p('see ', ref('nope'))));
    expect(text).toContain('??');
    expect(flat(text)).toContain('Figure 1. Lost');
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

describe('what is too wide or stands in an awkward place', () => {
  /** The furthest right that text reaches, in points, and the page's width. */
  async function reach(body: ReturnType<typeof doc>, settings: Partial<DocumentSettings> = {}) {
    const { pdf } = await engine.typeset(toTypst({ body, settings: { ...DEFAULT_SETTINGS, ...settings }, bibliography: '' }, new Map()));
    const page = await (await getDocument({ data: pdf.slice(), verbosity: 0 }).promise).getPage(1);
    const { items } = await page.getTextContent();
    return Math.max(...items.map((item) => ('str' in item && item.str.trim() ? item.transform[4] + item.width : 0)));
  }
  const RIGHT = ((210 - 27) / 25.4) * 72 + 1;

  test.each([
    ['a long address', doc(p('See https://example.org/a/very/long/address/that/goes_on/and/on/without/any/space?and=more&than=that#until-the-end-of-the-line'))],
    ['a word that never ends', doc(p('x'.repeat(200)))],
    ['a long equation', doc(equation('e', Array.from({ length: 40 }, (_, i) => `x_{${i}}`).join('+')))],
    ['a table with many columns', doc(table('t', 'Wide', [Array.from({ length: 14 }, (_, i) => `Measurement${i}`), Array.from({ length: 14 }, () => '1')]))],
    ['a table with long text', doc(table('t', 'Long', [['Name', 'Description'], ['incomprehensibilities', 'words and more words '.repeat(12)]]))],
  ])('%s stays on the page', async (_name, body) => {
    expect(await reach(body)).toBeLessThan(RIGHT);
  });

  test('a long title is shortened at the top of the page, and formulas in it are not LaTeX', async () => {
    const title = (...c: Parameters<typeof p>) => doc(n('title', null, ...c), ...Array.from({ length: 40 }, () => p('Words that fill a page. '.repeat(20))));
    const long = await exported(title('A title that goes on for so long that it can never fit into one line at the top of a page of this size, not even with the smallest of letters'));
    expect(long.pages[1]!.text).toMatch(/^A title that goes on [^]*?…/);
    const formula = await exported(title('On ', math('\\alpha^2'), ' decay'));
    expect((formula.meta.info as { Title: string }).Title).toBe('On α2 decay');
    expect(formula.pages[1]!.text).not.toContain('alpha');
  });

  test('two notes in a row are kept apart', async () => {
    expect((await exported(doc(p('word', footnote('a'), footnote('b'), ' end')))).pages[0]!.text).toMatch(/word\s*1\s*,\s*2\s*end/);
  });

  test('notes in the header of a table that goes over pages are counted once', async () => {
    const long = (...head: Parameters<typeof p>) => {
      const row = (type: string, ...c: Parameters<typeof p>) => n('table_row', null, n(type, null, p(...c)));
      return doc(n('table_figure', { id: 't' }, n('caption', null, 'Long'), n('table', null, row('table_header', ...head), ...Array.from({ length: 70 }, (_, i) => row('table_cell', String(i))))));
    };
    expect((await exported(long('Head'))).text.match(/Head/g)!.length).toBeGreaterThan(1);
    const { text } = await exported(long('Head', footnote('Only once')));
    expect(text.match(/Only once/g)).toHaveLength(1);
    expect(text.match(/Head/g)).toHaveLength(1);
  });

  test('empty lines and two page breaks in a row are kept', async () => {
    const top = async (...c: Parameters<typeof doc>) => (await exported(doc(...c))).pages.length;
    expect(await top(p('a'), n('page_break', null), n('page_break', null), p('b'))).toBe(3);
    expect(await top(p('a'), ...Array.from({ length: 60 }, () => p()), p('b'))).toBe(2);
    expect(await top(p('a'), ...Array.from({ length: 60 }, () => p()))).toBe(1);
  });

  test('\\tag names an equation without a number, and tabs stay', async () => {
    const { text } = await exported(doc(equation('e', 'a=b\\tag{*}', false), equation('f', 'c=d\\tag{x}'), p('left\tright')));
    expect(text).toContain('(*)');
    expect(text).toContain('(1)');
    expect(text).not.toContain('(x)');
    expect(text).toMatch(/left\s+right/);
  });

  test('an empty heading is not in the contents', async () => {
    const { outline } = await exported(doc(n('toc', null), h(1, 'a', 'One'), h(1, 'b'), p('x')));
    expect(outline).toHaveLength(1);
  });

  test('equations over several lines go on over the page break', async () => {
    const rows = Array.from({ length: 60 }, (_, i) => `a_{${i}} &= b`).join(' \\\\ ');
    expect((await exported(doc(equation('e', `\\begin{align}${rows}\\end{align}`)))).pages.length).toBeGreaterThan(1);
  });
});

const BIB = '@article{noether, author = {Noether, Emmy}, title = {Invariant $x^2$ problems}, journal = {Nachr.}, year = {1918}, doi = {10.1/a_b}}\n@book{knuth, author = {Knuth, Donald}, title = {The Book}, publisher = {Addison}, year = {1984}}';
const cite = (key: string) => n('citation', { key });
describe('citations and the list of sources', () => {
  const body = doc(p('See ', cite('knuth'), cite('noether'), footnote('Also ', cite('knuth')), '. And ', cite('gone'), '.'), n('bibliography', null));
  const pdfOf = async (citationStyle: DocumentSettings['citationStyle'], content = body) => {
    const { warnings, ...request } = toTypst({ body: content, settings: { ...DEFAULT_SETTINGS, citationStyle }, bibliography: BIB }, new Map());
    return { ...(await open((await engine.typeset(request)).pdf)), warnings };
  };

  test('with numbers', async () => {
    const { text, outline, warnings, pages } = await pdfOf('numeric');
    expect(flat(text)).toMatch(/See \[1, 2\]/);
    expect(flat(text)).toMatch(/References .*\[1\] D\. Knuth, The Book, Addison, 1984\. .*\[2\] E\. Noether, “Invariant 𝑥\s?2 problems”/u);
    expect(outline.map((o) => o.title)).toContain('References');
    expect(warnings).toEqual([{ kind: 'missing-source', detail: 'gone' }]);
    expect(pages[0]!.links.length).toBeGreaterThanOrEqual(4);
  });

  test('with author and year, in alphabetical order', async () => {
    const { text } = await pdfOf('author-year');
    expect(flat(text)).toMatch(/See \(Knuth, 1984; Noether, 1918\)/);
    expect(flat(text)).toMatch(/References .*Knuth, D\. \(1984\)\. .*Noether, E\. \(1918\)/);
  });

  test('without a list, and with two lists', async () => {
    expect((await pdfOf('numeric', doc(p(cite('knuth'))))).warnings).toEqual([{ kind: 'no-bibliography', detail: '' }]);
    expect((await pdfOf('numeric', doc(p(cite('knuth')), n('bibliography', null), n('bibliography', null)))).text.match(/The Book/g)).toHaveLength(2);
  });
});

describe('on the page', () => {
  /** Where pieces of text are: the page, and the distance from its left and its lower edge. */
  async function places(body: ReturnType<typeof doc>, settings: Partial<DocumentSettings> = {}) {
    const { warnings: _, ...request } = toTypst({ body, settings: { ...DEFAULT_SETTINGS, ...settings }, bibliography: '' }, new Map());
    const pdf = await getDocument({ data: (await engine.typeset(request)).pdf.slice(), verbosity: 0 }).promise;
    const found: { page: number; text: string; x: number; y: number; width: number; size: number }[] = [];
    for (let page = 1; page <= pdf.numPages; page++)
      for (const item of (await (await pdf.getPage(page)).getTextContent()).items)
        if ('str' in item && item.str.trim()) found.push({ page, text: item.str, x: item.transform[4], y: item.transform[5], width: item.width, size: Math.hypot(item.transform[0], item.transform[1]) });
    return found;
  }
  const line = 'The quick brown fox jumps over the lazy dog while the experiment measures the temperature dependence of the conductivity. ';
  const cellsOf = (...rows: Parameters<typeof p>[]) => rows.map((row, r) => n('table_row', null, ...row.map((content) => n(r ? 'table_cell' : 'table_header', null, content === '' ? p() : p(content)))));

  test('a footnote is on the page of its mark', async () => {
    for (const before of [38, 39, 40, 41]) for (const lines of [2, 3, 4]) {
      const found = await places(doc(...Array.from({ length: before }, (_, i) => p(`Line ${i}.`)), p(line.repeat(lines - 1), 'MARKX', footnote('NOTEX'), ' tail of the paragraph.'), p(line), p(line)));
      const pageOf = (word: string) => found.find((item) => item.text.includes(word))!.page;
      expect(pageOf('NOTEX'), `${before} ${lines}`).toBe(pageOf('MARKX'));
    }
  });

  test.each([math('\\displaystyle\\frac{1}{\\sqrt{2\\pi\\sigma^2}}\\exp\\left(-\\frac{(x-\\mu)^2}{2\\sigma^2}\\right)'), 'ENSG00000139618_BRCA2_ex11', 'Methylenedioxymethamphetamine', 'NM_000059.4:c.5946delT_hg38'])('a cell stays in its column: %#', async (wide) => {
    for (const template of ['paper', 'report'] as const) {
      const found = await places(doc(n('table_figure', { id: 't' }, n('caption', null), n('table', null, ...cellsOf(['A', 'B', 'C'], [line, wide, `ZZZ ${line}`])))), { template });
      const next = found.find((item) => item.text.includes('ZZZ'))!.x;
      const inside = found.filter((item) => item.x < next - 1);
      expect(Math.max(...inside.map((item) => item.x + item.width))).toBeLessThan(next);
    }
  });

  test('short columns keep their lines whole beside a long one', async () => {
    const rows = Array.from({ length: 8 }, (_, i) => [`${i}`, `Sample ${i + 10}`, '3.14', i ? '' : line.repeat(2)]);
    expect((await places(doc(n('table_figure', { id: 't' }, n('caption', null), n('table', null, ...cellsOf(['No.', 'Name', 'Value', 'Comment'], ...rows)))))).map((item) => item.text)).toContain('Sample 10');
  });

  test('a short table moves to the next page whole, a long one goes on there', async () => {
    const make = (rows: number) => places(doc(...Array.from({ length: 37 }, (_, i) => p(`Line ${i}.`)), n('table_figure', { id: 't' }, n('caption', null), n('table', null, ...cellsOf(['Head'], ...Array.from({ length: rows }, (_, i) => [`cell${i}`]))))));
    const pages = (found: Awaited<ReturnType<typeof make>>) => new Set(found.filter((item) => item.text.startsWith('cell')).map((item) => item.page)).size;
    expect(pages(await make(4))).toBe(1);
    expect(pages(await make(60))).toBeGreaterThan(1);
  });

  test('a long equation has its number once, in the font of the text', async () => {
    const latex = `\\begin{aligned}${Array.from({ length: 50 }, (_, i) => `a_{${i}}&=b`).join('\\\\')}\\end{aligned}`;
    const found = await places(doc(equation('e', latex), p('x')));
    expect(new Set(found.map((item) => item.page)).size).toBeGreaterThan(1);
    expect(found.filter((item) => item.text === '(1)')).toHaveLength(1);
  });

  test('what is made much smaller to fit is reported', async () => {
    const { warnings: _, ...request } = toTypst({ body: doc(equation('e', Array.from({ length: 30 }, (_, i) => `\\alpha_{${i}}x^{${i}}`).join('+')), p('x')), settings: DEFAULT_SETTINGS, bibliography: '' }, new Map());
    expect((await engine.typeset(request)).small).toEqual({ equation: 1, table: 0 });
    const plain = toTypst({ body: doc(equation('e', 'x')), settings: DEFAULT_SETTINGS, bibliography: '' }, new Map());
    expect((await engine.typeset(plain)).small).toEqual({ equation: 0, table: 0 });
  });

  test('a matrix taller than the page, and a long formula in brackets in the text, stay on the paper', async () => {
    const tall = `\\begin{pmatrix}${Array.from({ length: 60 }, (_, i) => `a_{${i}}`).join('\\\\')}\\end{pmatrix}`;
    const wide = `\\left(${Array.from({ length: 16 }, (_, i) => `a_{${i}}x^{${i}}`).join('+')}\\right)`;
    const found = await places(doc(equation('e', tall), p('Here ', math(wide), ' end.')));
    for (const item of found.filter((item) => !(/^\d$/.test(item.text) && Math.abs(item.x - 295) < 8 && item.y < 50))) {
      expect(item.y).toBeGreaterThan(50);
      expect(item.x + item.width).toBeLessThan(595 - 50);
    }
  });

  test('a root reaches over everything under it, and a root sign in the text stands on the line', async () => {
    for (const font of ['libertinus', 'stix'] as const) {
      const own = await startEngine(font);
      const { warnings: _, ...request } = toTypst({ body: doc(equation('e', '\\sqrt{\\frac{a}{b}}'), p('Root √ sign')), settings: { ...DEFAULT_SETTINGS, font }, bibliography: '' }, new Map());
      const page = await (await getDocument({ data: (await own.typeset(request)).pdf.slice(), verbosity: 0 }).promise).getPage(1);
      const items = (await page.getTextContent()).items.flatMap((item) => ('str' in item && item.str.trim() ? [item] : []));
      const inFormula = items.slice(0, items.findIndex((item) => item.str.includes('Root')));
      // Any other font has no roots that grow.
      expect(new Set(inFormula.filter((item) => !item.str.includes('(1)')).map((item) => item.fontName)).size, font).toBe(1);
      expect(items.some((item) => item.str.includes('√') && !inFormula.includes(item)), font).toBe(true);
    }
  });

  test('a shortened header leaves formulas whole', async () => {
    const title = n('title', null, 'On the Convergence of ', math('\\sum_{n=1}^\\infty\\frac{1}{n^s}'), ` and ${'the Unreasonable Effectiveness of It '.repeat(4)}`);
    const found = await places(doc(title, n('page_break', null), p('x')), { runningHeader: true });
    const header = found.filter((item) => item.page === 2 && item.y > 750).map((item) => item.text).join('');
    expect(header).toContain('…');
    expect(header).not.toContain('∑n=1');
    expect(header.length).toBeGreaterThan(40);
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
    expect(flat(text)).toContain('Abbildung 1. x');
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

describe('ready-made looks', () => {
  const cell = (text: string) => n('table_cell', null, p(text));
  const wide = n('table_figure', { id: 'wide' }, n('caption', null, 'Wide one'), n('table', null, n('table_row', null, ...['first column here', 'second column here', 'third column here', 'fourth column here'].map(cell))));
  const article = () => doc(
    n('title', null, 'A title over everything', footnote('Title note')), n('authors', null, 'Ada Example'), n('abstract', null, p('In short, it works.')),
    h(1, 'a', 'Start'), p('Words ', ref('wide'), ' and ', ref('eq'), ' ', 'and more words '.repeat(60), footnote('Body note')), equation('eq', 'a^2 + b^2 = c^2'),
    wide, n('figure', { id: 'fig', asset: 'pic', width: 100 }, n('caption', null, 'Across')), n('toc', null), p('even more words '.repeat(400)),
  );
  const pic = { id: 'pic', bytes: PIXEL, type: 'image/png', width: 400, height: 200 };

  test.each(Object.keys(FORMATS) as Format[])('%s has everything in it, and references work', async (format) => {
    const { text, pages, broken, warnings } = await exported(article(), FORMATS[format].settings, [pic]);
    for (const part of ['A title over everything', 'Ada Example', 'In short, it works.', 'Title note', 'Body note', 'fourth column here', 'Across']) expect(flat(text)).toContain(part);
    expect([broken, warnings]).toEqual([[], []]);
    expect(pages.flatMap((page) => page.links).length).toBeGreaterThan(5);
  });

  const places = async (format: Format) => {
    const own = await startEngine(FORMATS[format].settings.font);
    const { warnings: _, ...request } = toTypst({ body: article(), settings: { ...DEFAULT_SETTINGS, ...FORMATS[format].settings }, bibliography: '' }, new Map([['pic', pic]]));
    const pdf = await getDocument({ data: (await own.typeset(request)).pdf.slice(), verbosity: 0 }).promise;
    const items = [];
    for (let i = 1; i <= pdf.numPages; i++) for (const item of (await (await pdf.getPage(i)).getTextContent()).items) if ('str' in item && item.str.trim()) items.push({ page: i, text: item.str, x: item.transform[4] as number, y: item.transform[5] as number });
    return items;
  };

  test('a journal has two columns below one title, and wide tables go across', async () => {
    const items = await places('journal');
    const lines = items.filter((item) => item.text.includes('more words'));
    const edges = (from: number, to: number) => Math.min(...lines.filter(({ x }) => x >= from && x < to).map(({ x }) => x));
    expect(edges(0, 250)).toBeLessThan(75);
    expect(edges(300, 600)).toBeLessThan(320);
    const columns = items.filter((item) => /(first|fourth) column here/.test(item.text)).map((item) => item.x);
    expect(columns[1]! - columns[0]!).toBeGreaterThan(200);
  });

  test('a manuscript counts its lines, but not in the title', async () => {
    const items = await places('manuscript');
    const numbers = items.filter((item) => /^\d+$/.test(item.text) && item.x < 70).map((item) => Number(item.text));
    expect(numbers.slice(0, 4)).toEqual([1, 2, 3, 4]);
    expect(numbers.length).toBeGreaterThan(40);
    // Nothing in tables and footnotes is counted.
    const beside = (text: string) => items.find((item) => item.text.includes(text))!;
    for (const text of ['first column here', 'Body note']) {
      const { page, y } = beside(text);
      expect(numbers.length && items.filter((item) => item.page === page && Math.abs(item.y - y) < 4 && /^\d+$/.test(item.text) && item.x < 70)).toEqual([]);
    }
  });

  test('a thesis has its title on a page of its own', async () => {
    const items = await places('thesis');
    expect(items.find((item) => item.text === 'Ada Example')!.page).toBe(1);
    expect(items.find((item) => item.text.includes('Start'))!.page).toBe(2);
  });
});

test('a first line starts where the writer put it', async () => {
  const moved = (indent: boolean | null, text: string) => n('paragraph', { indent }, text);
  const starts = async (settings: Partial<DocumentSettings>) => {
    const { pages } = await exported(doc(moved(null, 'Alpha'), moved(null, 'Beta'), moved(true, 'Gamma'), moved(false, 'Delta'), moved(null, 'Omega')), settings);
    const { at } = pages[0]!;
    return ['Beta', 'Gamma', 'Delta', 'Omega'].map((word) => at.get(word)! - at.get('Alpha')! > 5);
  };
  expect(await starts({ paragraphs: 'gap' })).toEqual([false, true, false, false]);
  expect(await starts({ paragraphs: 'indent' })).toEqual([true, true, false, true]);
});
