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

describe('the guide', () => {
  const guide = readFileSync('docs/MODULO-FILES.md', 'utf8');
  const examples = [...guide.matchAll(/````modulo\n([^]*?)\n````/g)].map((found) => found[1]!);
  test('its examples and the starter file open without a complaint', () => {
    expect(examples).toHaveLength(2);
    for (const example of [...examples, readFileSync('examples/starter.modulo', 'utf8')]) expect(readText(example).notes).toEqual([]);
  });
  test('its names become the numbers it promises', () => {
    const { body, settings } = readText(examples[1]!).document;
    const { labels } = computeNumbering(body, settings);
    const named = (id: string, form: 'full' | 'number') => referenceText(labels.get(id)!, form, settings.language)?.replace(/\u00a0/g, ' ');
    expect([named('eq-newton', 'full'), named('tab-results', 'full'), named('sec-method', 'number')]).toEqual(['Eq. (1)', 'Table 1', '1']);
  });
});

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
      template: 'report', font: 'source-serif', language: 'de-DE', paper: 'us-letter', numberHeadings: false, fontSize: 12, margins: 'narrow',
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
    expect(lines('---\nmodulo: 1\nlanguage: de-CH\n---\n"Ja"')).toEqual(['paragraph: „Ja“']);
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
    '\\end{align}', '\\[', '\\]', '\\(', '"', "'", 'word', ' ', '\\', '\\newpage', '[toc]', '[references]', '\t', '{', '}', '😀', '\u0000',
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

describe('nothing is lost, however it is written', () => {
  const words = (source: string) => lines(source).join('\n');

  test('footnotes after a table caption, and in the caption', () => {
    expect(words('Before^[zero].\n\nTable: Cap[^2]\n\n| a^[in] |\n|---|\n| b |\n\nText^[one] and[^1].\n\n[^1]: Second.\n[^2]: Third.')).toBe(
      ['paragraph: Before^[zero].', 'table_figure(caption: Cap^[Third.] | table(table_row(table_header(paragraph: a^[in])) | table_row(table_cell(paragraph: b))))', 'paragraph: Text^[one] and^[Second.].'].join('\n'));
    expect(words('---\nmodulo: 1\ntitle: T[^1]\nabstract: A[^1b]\n---\nB\n\n[^1]: N\n\n[^1b]: M')).toBe('title: T^[N]\nabstract(paragraph: A^[M])\nparagraph: B');
  });

  test('braces that are not a name do not take long, and stay', () => {
    const start = performance.now();
    const pairs = Array.from({ length: 40 }, (_, i) => `k${i}=0.${i}`).join(',');
    expect(words(`We used: {${pairs}} for training.`)).toContain('k39=0.39} for');
    expect(words(`Name: {${'.a'.repeat(60)}`)).toContain('{.a.a');
    expect(performance.now() - start).toBeLessThan(300);
    expect(words('The solution: {n=3}\n\n# The case {n=2}\n\n# B')).toBe('paragraph: The solution: {n=3}\nheading1: The case {n=2}\nheading1: B');
  });

  const row = (source: string) => {
    const cells: string[] = [];
    readText(source).document.body.descendants((node) => void (node.type.name === 'table_cell' && cells.push(show(node.firstChild!).replace('paragraph: ', ''))));
    return cells;
  };
  test('money, norms and bars in a table', () => {
    const table = (line: string) => `| a | b | c |\n|---|---|---|\n${line}`;
    expect(row(table('| Coffee | \\$5 | \\$6 |'))).toEqual(['Coffee', '$5', '$6']);
    expect(row(table('| Coffee | $5 | $6 |'))).toEqual(['Coffee', '$5', '$6']);
    expect(row(table('| $\\|x\\|$ | $\\left\\|A\\right\\|$ | $|y|$ |'))).toEqual(['$\\|x\\|$', '$\\left\\|A\\right\\|$', '$|y|$']);
    expect(row(table('| $P(A\\|B)$ | `p|q` | x |'))).toEqual(['$P(A|B)$', '<code>p|q</>', 'x']);
  });
  test('cells beyond the last column', () => {
    const source = '| a | b |\n|---|---|\n| 1 | P(A|B) = 0.5 | more |\n| 2 | x | |';
    expect(row(source)).toEqual(['1', 'P(A|B) = 0.5 | more', '2', 'x']);
    expect(notes(source)).toEqual([expect.stringMatching(/^A row of a table has more cells than the first one/)]);
  });

  test('lists and formulas in the abstract', () => {
    expect(words('---\nmodulo: 1\nabstract: |\n  We show:\n\n  - first result\n\n  $$\n  a=b\n  $$\n---\nx')).toBe('abstract(paragraph: We show: | paragraph: • first result | paragraph: $a=b$)\nparagraph: x');
  });
  test('header lines that are not indented, or not known', () => {
    expect(words('---\nmodulo: 1\nabstract: |\nWe show\nthis.\n---\nx')).toBe('abstract(paragraph: We show this.)\nparagraph: x');
    expect(words('---\nmodulo: 1\nabstract: We show\nthis.\ntitle: T\n---\nx')).toBe('title: T\nabstract(paragraph: We show this.)\nparagraph: x');
    expect(notes('---\nmodulo: 1\nkeywords: a, b\ntemplate: booklet\nlanguage: es\n---\nx')).toEqual([
      '“keywords” in the header has no place in the document and was left out: a, b', '“booklet” isn’t a possible value of “template”. The usual one is used.', '“es” isn’t a possible value of “language”. The usual one is used.',
    ]);
  });
  test('a header without its end', () => {
    for (const end of ['', '\n\n---\n\n# Two\n\nb']) expect(words(`---\nmodulo: 1\ntitle: T\n\n# One\n\nAll of this.${end}`)).toMatch(/^title: T\nheading1: One\nparagraph: All of this\./);
    expect(words('---\nmodulo: 1\ntitle: T\n\nAll of this.\n\n---\n\nb')).toBe('title: T\nparagraph: All of this.\nparagraph: b');
    expect(words('---\n\nHello there.\n\n---\n\nb')).toBe('paragraph: Hello there.\nparagraph: b');
  });

  test('numbers that belong to a heading', () => {
    expect(words('# 1914 Outbreak\n\n# 1915 Stalemate\n\n# 1916 Verdun')).toBe('heading1: 1914 Outbreak\nheading1: 1915 Stalemate\nheading1: 1916 Verdun');
    expect(words('# 3 Gründe\n\n# 5 Tipps')).toBe('heading1: 3 Gründe\nheading1: 5 Tipps');
    expect(words('# Introduction\n\n# 1. Methods\n\n## 1.1 Data\n\n## 1.2 Model\n\n# 2. Results')).toBe('heading1: Introduction\nheading1: Methods\nheading2: Data\nheading2: Model\nheading1: Results');
  });

  test('brackets with a backslash are brackets, unless there is a formula in them', () => {
    expect(words('As in \\[1, 2\\] and \\[sic\\], but \\[\\alpha\\] and \\[x^2\\].')).toBe('paragraph: As in [1, 2] and [sic], but $\\alpha$ and $x^2$.');
  });

  test('names with letters of any language, and keys with other signs', () => {
    expect(words('# Einführung {#sec-einführung}\n\n# B\n\nSiehe @sec-einführung.')).toBe('heading1#sec-einführung: Einführung\nheading1: B\nparagraph: Siehe {sec-einführung}.');
    const source = 'See [@müller2020], [@DBLP:conf/nips/V17; @2020x] and [@a, p. 3].\n\n```bibtex\n@misc{müller2020, title={A}}\n@misc{DBLP:conf/nips/V17, title={B}}\n@misc{2020x, title={C}}\n@misc{a, title={D}}\n```';
    const keys: string[] = [];
    const { document, notes: found } = readText(source);
    document.body.descendants((node) => void (node.type.name === 'citation' && keys.push(String(node.attrs.key))));
    expect(keys).toEqual(['müller2020', 'DBLP:conf/nips/V17', '2020x', 'a']);
    expect(document.body.firstChild!.child(document.body.firstChild!.childCount - 2).attrs.page).toBe('p. 3');
    expect(found).toEqual([]);
  });
  test('sources in an ordinary code block, missing sources and \\cite', () => {
    const { document, notes: found } = readText('See [@smith2020], \\cite{smith2020, b} and \\citep[p. 2]{b}.\n\n```\n@article{smith2020, title={A}}\n@misc{b, title={B}}\n```');
    expect(document.body.children.map((node) => node.type.name)).toEqual(['paragraph', 'bibliography']);
    expect(document.body.firstChild!.children.filter((node) => node.type.name === 'citation')).toHaveLength(4);
    expect(found).toEqual([]);
    expect(lines('See [@smith2020].')).toEqual(['paragraph: See citation.', 'bibliography']);
    expect(notes('See [@smith2020].')).toEqual(['“smith2020” is cited, but isn’t among the sources.']);
  });

  test('captions written differently', () => {
    const table = '\n\n| a |\n|---|\n| b |';
    for (const caption of ['**Table 1: Results**', '*Table 1: Results*', '**Table 1 – Results**', 'Table 1. Results', '**Table 1:** Results', ': Results']) expect(lines(caption + table)[0], caption).toMatch(/^table_figure\(caption: Results \|/);
    expect(lines(`2024: The good year${table}`)[0]).toBe('paragraph: 2024: The good year');
    expect(words('![Seen from above](placeholder){#fig-a width=50%}\n*Figure 1: The setup*\n\n![D](placeholder){#fig-b}\n![E](placeholder) {#fig-c}')).toBe(
      'figure#fig-a(caption: The setup)\nfigure#fig-b(caption: D)\nfigure#fig-c(caption: E)');
    expect(words('![C](placeholder){#fig-a}\n\n**Figure 1.** C\n\nFigure 1: shows')).toBe('figure#fig-a(caption: C)\nparagraph: Figure 1: shows');
  });

  test('double definitions, addresses without a use and text after a code block', () => {
    expect(notes('A[^1].\n\n[^1]: One.\n\n[^1]: Two.\n\n[1]: https://example.org "Smith 2020"')).toEqual([
      'The footnote “1” is written twice. The second one was left out: Two.', 'This address isn’t used in the text and was left out: https://example.org Smith 2020',
    ]);
    expect(words(`\`\`\`text\ncode\n\`\`\`\n\n${'A long text that goes on. '.repeat(20)}`)).toMatch(/^code_block: code\nparagraph: A long/);
  });
  test('a heading with a name is no title', () => {
    expect(lines('# Intro {#sec-intro}\n\nSee @sec-intro.')[0]).toBe('heading1#sec-intro: Intro');
    expect(notes('# A\n\nSee @sec-refs. [@a]\n\n# References {#sec-refs}\n\n```bibtex\n@misc{a, title={A}}\n```')).toEqual(['Something refers to “sec-refs”, but nothing has that name.']);
  });
  test('lists inside numbered ones with two spaces', () => {
    expect(words('1. one\n  - a\n    - deep\n  - b\n2. two')).toBe(
      'ordered_list(list_item(paragraph: one | bullet_list(list_item(paragraph: a | bullet_list(list_item(paragraph: deep))) | list_item(paragraph: b))) | list_item(paragraph: two))');
  });
});

test('a citation at the start of a paragraph may have a colon behind it', () => {
  const { document, notes } = readText('[@one]: the first to say so.\n\n```bibtex\n@book{one, title={One}}\n```\n');
  expect(document.body.firstChild!.firstChild!.attrs.key).toBe('one');
  expect(document.body.firstChild!.textContent).toBe(': the first to say so.');
  expect(notes).toEqual([]);
});

describe('what simulated users ran into', () => {
  test('a caption with a colon keeps its name', () => {
    for (const caption of ['Setup: the beam', 'Uses $x$: a symbol', 'The ratio 3: 4']) {
      const { document, notes } = readText(`See @fig-x.\n\n![${caption}](placeholder){#fig-x width=40%}`);
      expect(document.body.lastChild!.attrs).toMatchObject({ id: 'fig-x', width: 40 });
      expect(notes).toHaveLength(1);
    }
  });

  test('a citation stays one when its source can’t be read, so that it works once the source is repaired', () => {
    const source = 'As shown [@chen2020].\n\n```bibtex\n@article{chen2020, title={A}, year={2020}\n```';
    expect(show(readText(source).document.body.firstChild!)).toBe('paragraph: As shown citation.');
    expect(readText(source).document.bibliography).toContain('chen2020');
    expect(readText('As shown [@chen2020].').document.body.firstChild!.child(1).type.name).toBe('citation');
    expect(lines('Write to @home and [@home].')).toEqual(['paragraph: Write to @home and citation.', 'bibliography']);
  });
});

describe('what people and programs write twice', () => {
  const shape = (source: string) => readText(source).document.body.children.map((node) => `${node.type.name}: ${node.type.name === 'figure' || node.type.name === 'table_figure' ? node.firstChild!.textContent : node.textContent}`);
  test('a number in front of a caption', () => {
    expect(shape('![Figure 1: The setup](placeholder)')).toEqual(['figure: The setup']);
    expect(shape('![**Abb. 2.** Aufbau](placeholder)')).toEqual(['figure: Aufbau']);
    expect(shape('![Figure 8 of the old paper](placeholder)')).toEqual(['figure: Figure 8 of the old paper']);
  });
  test('the title, in the header and as a heading', () => {
    expect(shape('---\ntitle: Heat\n---\n\n# Heat\n\nText')).toEqual(['title: Heat', 'paragraph: Text']);
  });
});

test('headings without a number', () => {
  const { document } = readText('# One\n\n# Thanks {.unnumbered}\n\n# Also {-}\n\n# Two {#sec-two .unnumbered}');
  expect(document.body.children.map((node) => [node.textContent, node.attrs.numbered, node.attrs.id])).toEqual([['One', true, null], ['Thanks', false, null], ['Also', false, null], ['Two', false, 'sec-two']]);
});

test('the rules tell the truth about names in a sentence, pages and headings without a number', () => {
  const { document, notes } = readText('---\nmodulo: 1\nparagraphs: indent\n---\n\n\\citet{noether1918} showed it [@noether1918, p. 3].\n\n# Thanks {.unnumbered}\n\n```bibtex\n@book{noether1918, author={Noether, Emmy}, title={T}, year={1918}}\n```\n');
  const text = JSON.stringify([document.body.toJSON(), document.settings]);
  expect(text).toContain('"named":true');
  expect(text).toMatch(/"page":"p?\.? ?3"/);
  expect(text).toContain('"numbered":false');
  expect(text).toContain('"paragraphs":"indent"');
  expect(notes).toEqual([]);
});
