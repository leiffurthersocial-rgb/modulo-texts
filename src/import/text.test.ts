import { readFileSync } from 'node:fs';
import type { Node } from 'prosemirror-model';
import { describe, expect, test } from 'vitest';
import { computeNumbering, referenceText } from '../numbering/numbering';
import { readText } from './text';

const RULES = readFileSync('public/modulo-rules.md', 'utf8');
/** A short form that is easy to read: every block with its text, formulas in dollar signs, references in braces. */
function show(node: Node): string {
  const inline = (n: Node): string =>
    n.children.map((c) => {
      const name = c.type.name;
      let text = name;
      if (c.isText) text = c.text!;
      else if (name === 'math_inline') text = `$${c.attrs.latex}$`;
      else if (name === 'cross_ref') text = `{${c.attrs.target}${c.attrs.form === 'number' ? '#' : ''}}`;
      else if (name === 'footnote') text = `^[${inline(c)}]`;
      else if (name === 'hard_break') text = '/';
      return c.marks.reduceRight((inner, mark) => `<${mark.type.name}>${inner}</>`, text);
    }).join('');
  const id = node.attrs.id ? `#${node.attrs.id}` : '';
  if (node.isTextblock) return `${node.type.name}${node.attrs.level ?? ''}${id}: ${inline(node)}`;
  if (node.isAtom) return `${node.type.name}${id}${node.attrs.numbered === false ? '*' : ''}${node.attrs.latex ? `: ${node.attrs.latex}` : ''}`;
  return `${node.type.name}${id}(${node.children.map(show).join(' | ')})`;
}
const lines = (source: string) => readText(source).document.body.children.map(show);
const notes = (source: string) => readText(source).notes;

describe('the rules for AI assistants', () => {
  const example = /````modulo\n([^]*?)\n````/.exec(RULES)![1]!;
  test('their example opens without a complaint, except for the picture it leaves open', () => {
    const { document, notes } = readText(example);
    expect(notes).toEqual(['A picture is still to be added: The pendulum and its angle']);
    expect(document.body.children.map(show)).toMatchSnapshot();
    const { labels } = computeNumbering(document.body, document.settings);
    const references: (string | null)[] = [];
    document.body.descendants((n) => {
      if (n.type.name === 'cross_ref') references.push(referenceText(labels.get(String(n.attrs.target)), n.attrs.form as 'full' | 'number', 'en-GB'));
    });
    expect(references).toEqual(['Eq.\u00a0(1)', '1', 'Table\u00a01', 'Figure\u00a01']);
  });
  test('the same with words around it, in a code block', () => {
    const answer = ['Here is your document:', '', '````markdown', example, '````', '', 'The picture of the pendulum is missing. Shall I go on?'].join('\n');
    expect(lines(answer)).toEqual(lines(example));
    expect(lines(answer.replaceAll('````', '```'))).toEqual(lines(example));
  });
  test('everything else they promise', () => {
    expect(lines('[words]{.underline} [words]{.smallcaps} 1^st^ H~2~O `a_b` \\$5 and $x$ cost 5$')).toEqual([
      'paragraph: <underline>words</> <smallcaps>words</> 1<superscript>st</> H<subscript>2</>O <code>a_b</> $5 and $x$ cost 5$',
    ]);
    expect(lines('a\n\n[toc]\n\n\\newpage\n\n> q1\n>\n> q2\n\n1. one\n   - inner\n2. two')).toEqual([
      'paragraph: a', 'toc', 'page_break', 'quote(paragraph: q1 | paragraph: q2)',
      'ordered_list(list_item(paragraph: one | bullet_list(list_item(paragraph: inner))) | list_item(paragraph: two))',
    ]);
    expect(lines('A[^1] b.\n\n[^1]: The *note* with $x$.')).toEqual(['paragraph: A^[The <italic>note</> with $x$.] b.']);
    expect(lines('$$\n\\begin{aligned} a &= b \\\\ &= c \\end{aligned}\n$$ {#eq-a}')).toEqual(['math_block#eq-a: \\begin{aligned} a &= b \\\\ &= c \\end{aligned}']);
    const header = ['---', 'modulo: 1', 'template: report', 'language: de-CH', 'paper: us-letter', 'numberHeadings: false', 'fontSize: 12', 'margins: narrow', '---', 'x'];
    expect(readText(header.join('\n')).document.settings).toMatchObject({
      template: 'report', font: 'source-serif', language: 'de-CH', paper: 'us-letter', numberHeadings: false, fontSize: 12, margins: 'narrow',
    });
  });
});

describe('what assistants do differently is still understood', () => {
  test('ordinary Markdown: a title, an abstract, typed numbers and lines of dashes', () => {
    expect(lines('# My paper\n\n## Abstract\n\nShort.\n\n---\n\n## 1. Introduction\n\nText\n\n### 1.1 Aim\n\n#### Deep\n\n## 2. End')).toEqual([
      'title: My paper', 'abstract(paragraph: Short.)', 'heading1: Introduction', 'paragraph: Text', 'heading2: Aim', 'heading2: Deep', 'heading1: End',
    ]);
  });
  test('a heading that begins with a number of its own keeps it', () => {
    expect(lines('# A\n\n# 2001 in space\n\n# C')).toEqual(['heading1: A', 'heading1: 2001 in space', 'heading1: C']);
  });
  test('LaTeX habits', () => {
    const source = [
      'See \\eqref{eq:a} and Eq. \\ref{eq:a}.', '', '\\begin{equation}', '\\label{eq:a}', 'a = b', '\\end{equation}', '', '\\[ c \\]', '',
      '\\begin{align*}a &= b\\end{align*}', '', 'Inline \\(x\\) here.',
    ];
    expect(lines(source.join('\n'))).toEqual([
      'paragraph: See {eq:a#} and Eq. {eq:a#}.', 'math_block#eq:a: a = b', 'math_block*: c', 'math_block*: \\begin{align*}a &= b\\end{align*}', 'paragraph: Inline $x$ here.',
    ]);
  });
  test('the word for a reference written out', () => {
    expect(lines('Figure @fig-a and Abb. @fig-a, (@fig-a)\n\n![C](placeholder){#fig-a}')[0]).toBe('paragraph: Figure {fig-a#} and Abb. {fig-a#}, ({fig-a})');
  });
  test('captions below a table, in bold, and bars in formulas', () => {
    expect(lines('| a | b |\n|---|:-:|\n| $|x|$ | `p|q` |\nTable: C {#tab-x}')).toEqual([
      'table_figure#tab-x(caption: C | table(table_row(table_header(paragraph: a) | table_header(paragraph: b)) | table_row(table_cell(paragraph: $|x|$) | table_cell(paragraph: <code>p|q</>))))',
    ]);
    expect(lines('**Table 1.** C\n\n| a |\n|---|\n| b |')[0]).toMatch(/^table_figure\(caption: C \|/);
    expect(lines('Table 1 shows it.\n\n| a |\n|---|\n| b |')[0]).toBe('paragraph: Table 1 shows it.');
  });
  test('elements in places that cannot hold them', () => {
    expect(lines('- # H\n- | a |\n  |---|\n  | b |\n- ```\n  x\n  ```\n\nEnd')).toEqual([
      'bullet_list(list_item(paragraph: <bold>H</>) | list_item(paragraph: ) | list_item(paragraph:  | code_block: x))',
      expect.stringMatching(/^table_figure/), 'paragraph: End',
    ]);
    expect(lines('> $$\n> a\n> $$\n>\n> - x')).toEqual(['quote(paragraph: $a$ | paragraph: • x)']);
  });
  test('quotation marks, dashes and an apostrophe are printed properly', () => {
    expect(lines('"It\'s" -- \'so\' (c) ... `"a"--`')).toEqual(['paragraph: “It’s” – ‘so’ (c) … <code>"a"--</>']);
    expect(lines('---\nmodulo: 1\nlanguage: de-CH\n---\n"Ja"')).toEqual(['paragraph: «Ja»']);
  });
  test('addresses and handles are not references', () => {
    expect(lines('Write to ada@eq-mail.org or @ada, see https://example.org/@fig-a.')[0]).toContain('ada@eq-mail.org or @ada');
  });
  test('code inside the document', () => {
    expect(lines('```python\nif x:\n    y = "$1"  # |\n```')).toEqual(['code_block: if x:\n    y = "$1"  # |']);
  });
});

test('problems are named, and nothing is lost', () => {
  expect(notes('See @fig-x.\n\n$$\\frac{a$$\n\n[^2]: unused\n\n# A {#sec-a}\n\n# B {#sec-a}')).toEqual([
    expect.stringMatching(/^This formula can’t be read/),
    'The name “sec-a” is used more than once. References go to the first place.',
    'The footnote “2” isn’t used in the text and was left out.',
    'Something refers to “fig-x”, but nothing has that name.',
  ]);
});

test('pictures with a path are listed', () => {
  const { pictures, document } = readText('![A](images/a%20b.png "What it shows"){#fig-a width=40%}');
  expect([...pictures]).toEqual([['picture-1', 'images/a b.png']]);
  expect(document.body.firstChild!.attrs).toEqual({ id: 'fig-a', asset: 'picture-1', alt: 'What it shows', width: 40 });
});

test('no text can make it fail', () => {
  const pieces = [
    '---', 'modulo: 1', 'title: |', '  x', '$$', '$', '`', '```', '````', '> ', '- ', '1. ', '  ', '\n', '\n\n', '| a | b |', '|---|---|', '# ', '{#eq-a}', '@eq-a',
    '[^1]', '[^1]: ', '^[', ']', '![', '](x)', '**', '*', '_', '~a~', '^b^', '[', ']{.underline}', '<u>', '</u>', '<br>', '<!--', '-->', 'Table: ', '\\begin{align}',
    '\\end{align}', '\\[', '\\]', '\\(', '"', "'", 'word', ' ', '\\', '\\newpage', '[toc]', '\t', '{', '}', '😀', '\u0000',
  ];
  let seed = 7;
  const random = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
  for (let i = 0; i < 3000; i++) {
    const text = Array.from({ length: 1 + random(25) }, () => pieces[random(pieces.length)]).join('');
    try {
      readText(text);
    } catch (error) {
      throw new Error(`${JSON.stringify(text)}: ${String(error)}`, { cause: error });
    }
  }
});

test('sources given as BibTeX can be cited', () => {
  const { document, notes } = readText('# A\n\nShown [@noether1918; @hill] and by @hill, see [@gone]. Mail me@hill.org.\n\n# References\n\n```bibtex\n@article{noether1918, author = {Noether, Emmy}, title = {X}, year = {1918}}\n@book{hill, author = {Hill, E.}, title = {Y}, year = {1951}}\n```\n');
  const keys: string[] = [];
  document.body.descendants((node) => void (node.type.name === 'citation' && keys.push(String(node.attrs.key))));
  expect(keys).toEqual(['noether1918', 'hill', 'hill', 'gone']);
  expect(document.body.textBetween(0, document.body.content.size)).toContain('me@hill.org');
  expect(document.bibliography).toContain('@book{hill');
  expect(document.body.lastChild!.type.name).toBe('bibliography');
  expect(document.body.children.filter((node) => node.type.name === 'heading')).toHaveLength(1);
  expect(notes).toEqual(['“gone” is cited, but isn’t among the sources.']);
});
