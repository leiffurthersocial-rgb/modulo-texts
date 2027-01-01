import { Fragment, type Mark, type Node } from 'prosemirror-model';
import { describe, expect, test } from 'vitest';
import { readText } from '../import/text';
import { doc, equation, figure, footnote, h, math, n, p, ref, t, table } from '../schema/build';
import { sampleBody } from '../schema/sample';
import { schema } from '../schema/schema';
import { DEFAULT_SETTINGS, FORMATS, type DocumentSettings } from '../schema/settings';
import { toText, withReadableNames } from './text';

const BIB = '@book{one, title={One}, author={A, B}, year=2001}\n@book{two, title={Two}, author={C, D}, year=2002}';
const model = (body: Node, settings: Partial<DocumentSettings> = {}, bibliography = '') => ({ body, settings: { ...DEFAULT_SETTINGS, ...settings }, bibliography });

/** What text can't tell apart: empty lines, spaces at the ends, and names nothing refers to. */
function plainForm(node: Node): unknown {
  const targets = new Set<string>();
  node.descendants((each) => void (each.type.name === 'cross_ref' && targets.add(String(each.attrs.target))));
  const clean = (each: Node): Node | null => {
    if (each.isText) return each;
    let content: Node[] = [];
    each.forEach((child) => {
      const made = clean(child);
      if (made) content.push(made);
    });
    if (each.inlineContent && each.type.name !== 'code_block') {
      content = [...Fragment.fromArray(content).content];
      const isBlank = (child?: Node) => child?.type.name === 'hard_break' || (child?.isText && !child.text!.trim());
      while (isBlank(content[0])) content.shift();
      while (isBlank(content.at(-1))) content.pop();
      if (content[0]?.isText) content[0] = schema.text(content[0].text!.trimStart(), content[0].marks);
      if (content.at(-1)?.isText) content.push(((last) => schema.text(last.text!.trimEnd(), last.marks))(content.pop()!));
      if (!content.length && each.type.name === 'paragraph') return null;
    }
    if (each.type.name === 'list_item' && content[0]?.type.name !== 'paragraph') content.unshift(schema.node('paragraph'));
    if (/^(title|subtitle|authors|affiliation|abstract)$/.test(each.type.name) && !content.length) return null;
    // A backslash at the end of a formula gets something to stand in front of.
    if (each.type.name === 'math_inline') return schema.node('math_inline', { latex: String(each.attrs.latex).trim().replace(/\\( \{\})?$/, '') }, undefined, each.marks);
    const { id } = each.attrs as { id?: string | null };
    const attrs = 'id' in each.attrs ? { ...each.attrs, id: id && (targets.has(id) || (each.type.name === 'math_block' && each.attrs.numbered)) ? id : null } : each.attrs;
    return each.type.create(attrs, content, each.marks);
  };
  return clean(node)!.toJSON();
}
const roundTrip = (body: Node, settings: Partial<DocumentSettings> = {}, bibliography = '') => {
  const given = model(withReadableNames(body), settings, bibliography);
  const text = toText(given);
  return { given, text, read: readText(text) };
};
const expectSame = (body: Node, bibliography = '') => {
  const { given, text, read } = roundTrip(body, {}, bibliography);
  expect(plainForm(read.document.body), text).toEqual(plainForm(given.body));
};

test('the example document, as text', () => {
  const { text, read, given } = roundTrip(sampleBody());
  expect(text).toMatchSnapshot();
  expect(plainForm(read.document.body)).toEqual(plainForm(given.body));
  expect(read.notes).toEqual([]);
});

test('settings survive, and only unusual ones are written', () => {
  for (const settings of [...Object.values(FORMATS).map((format) => format.settings), { fontSize: 12.5 }, { paragraphs: 'gap' as const, columns: 2 as const }, { language: 'de-DE' as const, paper: 'us-letter' as const, citationStyle: 'author-year' as const, runningHeader: false, pageNumbers: false }]) {
    const { given, text, read } = roundTrip(doc(p('x')), settings);
    expect(read.document.settings, text).toEqual(given.settings);
    expect(read.notes).toEqual([]);
  }
  expect(roundTrip(doc(p('x')), FORMATS.journal.settings).text).toBe('---\nmodulo: 1\ntemplate: journal\nlanguage: en-GB\n---\n\nx\n');
});

test('random names become readable, and a name somebody chose stays', () => {
  const body = withReadableNames(doc(h(1, 'a8f2kq01zz', 'One'), equation('eq-energy', 'E'), equation('q1', 'F'), p(ref('q1'), ref('eq-energy'), ref('a8f2kq01zz'), ref('gone'))));
  expect(toText(model(body))).toContain('@eq-1<!-- -->@eq-energy<!-- -->@sec-1<!-- -->@sec-missing-1');
});

test('sources and citations', () => {
  const cite = (key: string) => n('citation', { key });
  expectSame(doc(p('As ', cite('one'), cite('two'), ' and ', cite('one'), '(see) say.'), n('bibliography', null)), BIB);
  expect(roundTrip(doc(p(cite('one')), n('bibliography', null)), {}, BIB).read.document.bibliography).toBe(BIB);
});

describe('what looks like something else stays text', () => {
  for (const words of [
    '# no heading', '- no list', '1. no list', '> no quote', '*a* _b_ `c` ~d~ ^e^', '$5 and $6', '[1]', '[sic]', '[x = 1] is', '[a\\b]', 'a | b', '\\newpage', '[toc]', '"straight" and \'single\'',
    'a -- b --- c ... d', 'https://example.org/a_b', 'mail@example.org @name', '&amp; & &#91;', '<b>x</b>', 'set {a}', 'Note: {#name}', 'C#', '#', '---', '===', ': x', 'Hi!', '\\label{x}', '$$', '\\(x^2\\)', '[^1]', '^[x]', '[@one]', '```', 'Table: x', 'a\u00a0b  c', '2020. A year', '+', '![x](y)', '[x](y)', '[x]{.underline}', '=', 'modulo: 1',
  ]) test(words, () => {
    expectSame(doc(n('title', null, words), p(words), h(2, null, words), n('quote', null, p(words)), p(t(words, 'bold'), 'x'), p(footnote(words)), table(null, words, [[words, 'b'], ['c', words]])));
  });
});

test('places where things could run together', () => {
  const b = (text: string) => t(text, 'bold');
  const i = (text: string) => t(text, 'italic');
  const item = (...children: Node[]) => n('list_item', null, ...children);
  expectSame(doc(p(b('a'), i('b'), b(' c '), i('"d"'), 'e', t('f', 'superscript'), t('2', 'subscript'), t('3', 'code'), math('x'), '5', math('y'), math('z'), b('!'), 'x')));
  expectSame(doc(p(math('\\text{$x$}'), ' ', math('a\\ '), ' ', math('\\|x\\| + |y|'))));
  expectSame(doc(n('bullet_list', null, item(p('a'))), n('bullet_list', null, item(p('b'), n('ordered_list', { start: 9 }, item(p('c')), item(p('d'), n('code_block', { language: 'js' }, 'x\n\n  y'), equation('eq-1', 'a\n=b')))))));
  expectSame(doc(n('bullet_list', null, item(p()), item(p(), n('bullet_list', null, item(p('x')))))));
  expectSame(doc(figure('fig-1', '', 'Cap'), p(b('Figure 1.'), ' tail'), table(null, '', [['a', 'b'], ['c', 'd']]), p('Table: no caption'), p(ref('fig-1'), 'x')));
  expectSame(doc(n('code_block', { language: '' }, '@book{x, title={y}}').type.create({ language: 'plain' }, schema.text('@book{x,\n```\n}')), h(1, 'one', 'Abc'), p(ref('one', 'number'), ref('one'), '.5')));
});

function randomFrom(seed: number) {
  const next = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32);
  const pick = <T>(list: readonly T[]): T => list[Math.floor(next() * list.length)]!;
  return { next, pick, times: <T>(max: number, make: () => T): T[] => Array.from({ length: Math.floor(next() * (max + 1)) }, make) };
}
const PIECES = ['word', ' ', ' and ', 'Größe', '*', '**', '_', '`', '$', '\\', '[', ']', '(', ')', '{', '}', '<', '>', '|', '~', '^', '@', '#', '-', '--', '...', '"', "'", '“', '”', '’', '.', ':', '!', '1', '1.', '5', '&', '&amp;', 'https://a.b', ' – ', '+', '=', ';', ','];
const FORMULAS = ['x', 'x_1', '\\frac{a}{b}', '|x|', '\\|x\\|', 'a \\in \\{1, 2\\}', '\\text{$y$}', 'x\\ ', '5', 'a < b', '\\alpha^*', 'f(x)'];

describe('random documents come back as they were', () => {
  const MARKS = ['bold', 'italic', 'underline', 'smallcaps', 'superscript', 'subscript', 'code', 'link'];
  for (let start = 0; start < 2000; start += 250) test(`from ${start}`, () => {
    for (let seed = start; seed < start + 250; seed++) {
      const r = randomFrom(seed * 7919 + 1);
      const marks = (): readonly Mark[] => r.next() < 0.6 ? [] : [...new Set(r.times(3, () => r.pick(MARKS)))].reduce<readonly Mark[]>((all, name) => schema.mark(name, name === 'link' ? { href: r.pick(['https://a.b/c_(d)', 'mailto:x@y.z']) } : null).addToSet(all), []);
      const text = () => Array.from({ length: 1 + Math.floor(r.next() * 4) }, () => r.pick(PIECES)).join('');
      const inline = (notes = true): Node[] => r.times(6, () => {
        const kind = r.next();
        if (kind < 0.7) return schema.text(text(), marks());
        if (kind < 0.8) return math(r.pick(FORMULAS).trim());
        if (kind < 0.86) return n('hard_break', null);
        if (kind < 0.92) return ref(r.pick(['sec-a', 'fig-a']), r.pick(['full', 'number']));
        if (kind < 0.96 || !notes) return n('citation', { key: r.pick(['one', 'two']), page: r.next() < 0.3 ? r.pick(['12', '3–5', 'ch. 3', 'Fig. 2b, top']) : '', named: r.next() < 0.3 });
        return n('footnote', null, ...inline(false).map((node) => node.mark([])));
      });
      const line = () => p(...inline());
      const some = () => p('Words ', ...inline());
      const list = (depth: number): Node => n(r.pick(['bullet_list', 'ordered_list']), null, ...Array.from({ length: 1 + Math.floor(r.next() * 3) }, () => n('list_item', null, some(), ...(depth < 3 && r.next() < 0.4 ? [r.next() < 0.5 ? list(depth + 1) : some()] : []))));
      const block = (): Node => r.pick([line, line, some, () => list(1), () => n('quote', null, some(), line(), some()), () => h(r.pick([2, 3]), null, 'H ', ...inline()), () => equation(null, r.pick(FORMULAS).trim(), false), () => n('code_block', { language: r.pick(['', 'js']) }, `${text()}\n  ${text()}x`), () => table(null, 'C', [['a', 'b'], ['c', 'd']]),
        () => n('table_figure', { id: null }, n('caption', null, ...inline()), n('table', null, ...[0, 1, 2].map((row) => n('table_row', null, ...[0, 1].map(() => n(row ? 'table_cell' : 'table_header', null, p('x', ...inline()))))))), () => figure(null, '', text())])();
      const body = doc(n('title', null, 'T ', ...inline()), n('abstract', null, some(), some()), h(1, 'sec-a', 'A ', ...inline()), figure('fig-a', '', 'F'), ...r.times(8, block), p('end'), n('bibliography', null));
      const { given, text: written, read } = roundTrip(body, {}, BIB);
      try {
        expect(plainForm(read.document.body)).toEqual(plainForm(given.body));
      } catch (error) {
        throw new Error(`seed ${seed}\n${written}\n${(error as Error).message}`, { cause: error });
      }
    }
  });
});
