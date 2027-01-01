// @vitest-environment jsdom
import { DOMParser } from 'prosemirror-model';
import { expect, test } from 'vitest';
import { schema } from '../../schema/schema';
import { cleanPastedHtml } from './paste';

const pasted = (html: string) => {
  const holder = document.createElement('div');
  holder.innerHTML = cleanPastedHtml(html);
  const d = DOMParser.fromSchema(schema).parse(holder);
  d.check();
  return d;
};

test('a table from a web page or spreadsheet becomes a table with a caption', () => {
  const d = pasted('<p>x</p><table><tbody><tr><td>1</td><td>2</td></tr></tbody></table>');
  expect(d.child(1).type.name).toBe('table_figure');
  expect(d.child(1).textContent).toBe('12');
  expect(pasted('<table><caption>Cap</caption><tr><td>1</td></tr></table>').firstChild!.firstChild!.textContent).toBe('Cap');
});

test('a table inside a table keeps its text', () => {
  expect(pasted('<table><tr><td>a<table><tr><td>b</td></tr></table></td></tr></table>').textContent).toBe('ab');
});

test('styles and scripts are dropped, text is kept', () => {
  const d = pasted('<style>p{}</style><script>1</script><div style="color:red;font-size:40px"><span>Hello</span> <b>you</b></div><!--c-->');
  expect(d.toString()).toBe('doc(paragraph("Hello ", bold("you")))');
});

test('formulas copied from pages that use KaTeX or MathJax stay formulas', () => {
  const katex = '<p>a <span class="katex"><span class="katex-mathml"><math><semantics><mrow><mi>x</mi></mrow><annotation encoding="application/x-tex">x^2</annotation></semantics></math></span><span class="katex-html">x2</span></span></p>';
  expect(pasted(katex).firstChild!.child(1).attrs.latex).toBe('x^2');
});

test('Google Docs text is not all bold', () => {
  expect(pasted('<b style="font-weight:normal"><p>Plain <span style="font-weight:700">bold</span></p></b>').toString()).toBe('doc(paragraph("Plain ", bold("bold")))');
});

test('Word lists and its empty office tags do not break anything', () => {
  expect(pasted('<p class="MsoNormal">A<o:p></o:p></p><p class="MsoListParagraph">1. B</p>').childCount).toBe(2);
});

test.each([['-3', 1], ['99999999', 1], ['x', 1], ['0', 0], ['4', 4]])('a pasted list that starts at %s', (start, expected) => {
  const holder = document.createElement('div');
  holder.innerHTML = `<ol start="${start}"><li>a</li></ol>`;
  const list = DOMParser.fromSchema(schema).parse(holder).firstChild!;
  expect(list.attrs.start).toBe(expected);
  expect(() => list.check()).not.toThrow();
});
