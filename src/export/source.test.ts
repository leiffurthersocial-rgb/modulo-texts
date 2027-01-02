import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { doc, equation, footnote, h, math, n, p, ref, t, table } from '../schema/build';
import { schema } from '../schema/schema';
import { sampleBody } from '../schema/sample';
import { DEFAULT_SETTINGS, FORMATS, type DocumentSettings } from '../schema/settings';
import type { Node } from 'prosemirror-model';
import { readText } from '../import/text';
import { computeNumbering } from '../numbering/numbering';
import { toLatex } from './latex';
import { toText } from './text';
import { toMarkdown } from './markdown';

const PIXEL = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='), (c) => c.charCodeAt(0));
const ASSETS = new Map([['pic', { id: 'pic', bytes: PIXEL, type: 'image/png', width: 1, height: 1 }]]);
const model = (body: Node, settings: Partial<DocumentSettings> = {}) => ({ body, settings: { ...DEFAULT_SETTINGS, ...settings }, bibliography: '' });
const item = (...children: Node[]) => n('list_item', null, ...children);
const NASTY = '#1 50% & $5_000 {a}^~ \\x <b> "q" `c` *s* [l] |p| -- --- 1. µ α ≈ → °';

/** Everything a document can contain, with characters that mean something in LaTeX and Markdown. */
const everything = () => doc(
  n('title', null, `Title ${NASTY}`, footnote('In the title')),
  n('subtitle', null, 'Sub & sub'),
  n('authors', null, 'A. Author & B. Author'),
  n('affiliation', null, 'University #1'),
  n('abstract', null, p(`Abstract ${NASTY}`), p('Second')),
  n('toc', null),
  h(1, 'one', 'One ', math('x_1'), ' ] ', footnote('In a heading')),
  p(NASTY, footnote('Note ', t('bold', 'bold'), ' 50%'), ' and ', t('code_{x}', 'code'), n('hard_break', null), '[after a break]'),
  p(n('hard_break', null), 'starts with a break', n('hard_break', null)),
  p(ref('one'), ', ', ref('eq'), ', ', ref('eq', 'number'), ', ', ref('fig'), ', ', ref('tab'), ', ', ref('gone')),
  p(t('a link', schema.mark('link', { href: 'https://example.org/a_b?x=1&y=50%25#z' }))),
  equation('eq', 'a &= b \\\\\n\n c &= d'),
  equation(null, 'a = b \\\\ c = d'),
  equation(null, '\\begin{align} a &= b \\\\ c &= d \\end{align}'),
  equation(null, '\\begin{pmatrix} a & b \\\\ c & d \\end{pmatrix}', false),
  equation(null, '\\frac{a}{'),
  equation(null, ''),
  n('bullet_list', null, item(p('[bracket] first'), n('ordered_list', { start: 3 }, item(p('three')), item(p('four'), p('more'))))),
  n('quote', null, p('Quoted'), p('twice')),
  n('code_block', { language: 'js' }, 'if (a < b) {\n\treturn "``` %";\n}'),
  n('figure', { id: 'fig', asset: 'pic', width: 40 }, n('caption', null, 'A pixel & ', math('y'), footnote('In a caption'))),
  n('figure', { id: null, asset: 'gone', width: 40 }, n('caption', null)),
  table('tab', 'Numbers | and pipes', [['A', '[B]'], ['1', '2 | 3'], ['a much longer cell that has to be broken into lines', '']]),
  n('page_break', null),
  h(3, null, 'Deep'),
  p('End.'),
);

const hasLatex = spawnSync('pdflatex', ['--version']).status === 0;
/** Runs LaTeX twice, so that references are filled in, and returns the PDF's text. */
function compile({ source, files }: ReturnType<typeof toLatex>): string {
  const folder = mkdtempSync(join(tmpdir(), 'modulo-'));
  for (const [path, bytes] of files) {
    mkdirSync(dirname(join(folder, path)), { recursive: true });
    writeFileSync(join(folder, path), bytes);
  }
  writeFileSync(join(folder, 'paper.tex'), source);
  for (let i = 0; i < 2; i++) {
    const { status, stdout } = spawnSync('pdflatex', ['-halt-on-error', '-interaction=nonstopmode', 'paper.tex'], { cwd: folder });
    if (status !== 0) throw new Error(stdout.toString().split('\n').filter((line) => /^!|^l\.\d/.test(line)).join('\n'));
  }
  return execFileSync('pdftotext', ['-layout', 'paper.pdf', '-'], { cwd: folder }).toString();
}

describe.skipIf(!hasLatex)('LaTeX compiles', () => {
  test('a document with every element and awkward characters', { timeout: 30_000 }, () => {
    const result = toLatex(model(everything()), ASSETS);
    const text = compile(result);
    expect(text).toContain('#1 50% & $5_000 {a}^~ \\x <b> "q" `c` *s* [l] |p| -- --- 1.');
    expect(text).toMatch(/Section 1, Eq\. \(1\), \(1\), Figure 1, Table 1, \?\?/);
    expect(text).toMatch(/3\. three/);
    for (const note of ['In a heading', 'Note bold 50%', 'In a caption']) expect(text).toContain(note);
    expect([...result.files.keys()]).toEqual(['images/figure-1.png']);
    // Two formulas with errors and one missing picture.
    expect(result.notes).toHaveLength(3);
  });
  test.each(['en-GB', 'de-DE', 'fr'] as const)('the example as a report in %s', { timeout: 30_000 }, (language) => {
    const text = compile(toLatex(model(sampleBody(), { language, ...FORMATS.report.settings }), ASSETS));
    expect(text).toContain('Clockmakers keep the swing below');
    expect(text).not.toContain('??');
  });
});

test('merged cells in LaTeX keep the columns in line', () => {
  const cell = (text: string, attrs = {}) => n('table_cell', attrs, p(...(text ? [text] : [])));
  const body = doc(p('x'), n('table_figure', { id: 't' }, n('caption', null, 'C'), n('table', null,
    n('table_row', null, cell('tall', { rowspan: 2 }), cell('wide', { colspan: 2 })),
    n('table_row', null, cell('b'), cell('c')))));
  const { source } = toLatex(model(body), new Map());
  expect(source).toContain('\\multirow{2}{*}{tall} & \\multicolumn{2}{l}{wide} \\\\');
  expect(source).toContain(' & b & c \\\\');
  if (hasLatex) expect(compile({ source, files: new Map(), notes: [] })).toMatch(/wide[\s\S]*b\s+c/);
});

test('Markdown keeps every element', () => {
  expect(toMarkdown(model(everything()), ASSETS).source).toMatchSnapshot();
  expect(toMarkdown(model(sampleBody()), ASSETS).source).toMatchSnapshot();
});

const BIB = '@article{noether, author = {Noether, Emmy}, title = {Invariant $x^2$ problems}, journal = {Nachr.}, year = {1918}, doi = {10.1/a_b}}\n@book{knuth, author = {Knuth, Donald}, title = {The Book}, publisher = {Addison}, year = {1984}}';

test('citations and sources as source text', () => {
  const cite = (key: string) => n('citation', { key });
  const body = doc(p('See ', cite('noether'), cite('knuth'), ' and ', cite('gone'), '.'), n('bibliography', null));
  const given = (citationStyle: DocumentSettings['citationStyle']) => ({ ...model(body, { citationStyle }), bibliography: BIB });
  expect(toMarkdown(given('numeric'), new Map()).source).toMatchSnapshot();
  expect(toMarkdown(given('author-year'), new Map()).source).toMatchSnapshot();
  const latex = (style: DocumentSettings['citationStyle']) => toLatex(given(style), new Map()).source.split('\\begin{document}')[1];
  expect(latex('numeric')).toMatchSnapshot();
  expect(latex('author-year')).toMatchSnapshot();
});

test('a heading without a number doesn’t count, and is still in the contents', () => {
  const body = doc(h(1, 'a', 'One'), n('heading', { level: 1, id: 'b', numbered: false }, 'Thanks'), h(1, 'c', 'Two'));
  expect(computeNumbering(body, { numberHeadings: true }).ordered.map(({ number }) => number)).toEqual(['1', '', '2']);
  const { source } = toLatex({ body, settings: DEFAULT_SETTINGS, bibliography: '' }, new Map());
  expect(source).toContain('\\section*{Thanks}\\addcontentsline{toc}{section}{Thanks}\\label{sec:thanks}');
  expect(toText({ body, settings: DEFAULT_SETTINGS, bibliography: '' })).toContain('# Thanks {.unnumbered}');
});

test('LaTeX that a co-author can work with', () => {
  const body = doc(n('affiliation', null, 'One', n('hard_break', null), 'Two'), h(1, 'k3j4', 'Größe und Form'), p('As in ', ref('e9'), ':'), equation('e9', 'x'), p('where x is a number, see ', ref('k3j4'), '.'), equation('e8', 'y'), p('A new one.'), table('t7', 'C', [['a', 'b', 'c', 'd'], ['1', '2', '3', '4']]));
  const { source, files } = toLatex({ body, settings: { ...DEFAULT_SETTINGS, columns: 2 }, bibliography: BIB }, new Map());
  expect(source).toContain('\\label{sec:grosse-und-form}');
  expect(source).toMatch(/\\eqref\{eq:1\}:\n\\begin\{equation\}\\label\{eq:1\}\nx\n\\end\{equation\}\nwhere x/);
  expect(source).toMatch(/\\end\{equation\}\n\nA new one/);
  expect(source).toContain('\\begin{table*}');
  expect(source).toContain('\\small One\\\\\n\\small Two');
  // Nothing is cited.
  expect([...files.keys()]).toEqual([]);
});

test('pages and names in citations as LaTeX', () => {
  const cite = (key: string, more = {}) => n('citation', { key, ...more });
  const body = doc(p(cite('noether', { page: '12' }), cite('knuth'), ' by ', cite('knuth', { named: true })), n('bibliography', null));
  expect(toLatex({ body, settings: DEFAULT_SETTINGS, bibliography: BIB }, new Map()).source).toContain('\\cite[{p.~12}]{noether}\\cite{knuth} by Knuth~\\cite{knuth}');
});

test('neighbouring citations share one \\cite, and bars stay inside the cells of a Markdown table', () => {
  const bibliography = '@misc{a, title={A}}\n@misc{b, title={B}}';
  const cite = (key: string) => n('citation', { key });
  const body = doc(p('See ', cite('a'), cite('b'), ' [sic].'), table('t', 'C', [['a', 'b'], ['x|y', '$5']]), n('bibliography', null));
  const document = { body, settings: DEFAULT_SETTINGS, bibliography };
  expect(toLatex(document, new Map()).source).toContain('See \\cite{a,b} ');
  const opened = readText(toMarkdown(document, new Map()).source).document.body;
  const words: string[] = [];
  opened.descendants((node) => void (node.isTextblock && words.push(node.textContent)));
  expect(words).toContain('See [1, 2] [sic].');
  expect(words).toContain('x|y');
  expect(words).toContain('$5');
  const withFormula = n('table_figure', { id: 't' }, n('caption', null), n('table', null, n('table_row', null, n('table_cell', null, p(math('\\|x\\| + |y|'))))));
  expect(toMarkdown({ ...document, body: doc(withFormula) }, new Map()).source).toContain('$\\Vert x\\Vert  + \\vert y\\vert$');
});

test('LaTeX refers to a section without a number by the name it has there', () => {
  const body = doc(p('See ', ref('abc123')), n('heading', { level: 1, id: 'abc123', numbered: false }, 'Thanks & co'));
  const { source } = toLatex({ body, settings: DEFAULT_SETTINGS, bibliography: '' }, new Map());
  const label = /\\label\{([^}]+)\}/.exec(source)![1]!;
  expect(source).toContain(`\\hyperref[${label}]`);
});

test('a source that is missing doesn’t break the group it is cited in', () => {
  const body = doc(p('x ', n('citation', { key: 'knuth' }), n('citation', { key: 'gone' }), '.'), n('bibliography', null));
  expect(toLatex({ body, settings: DEFAULT_SETTINGS, bibliography: BIB }, new Map()).source).toContain('x \\cite{knuth,gone}.');
});
