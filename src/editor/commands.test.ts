import { EditorState, TextSelection } from 'prosemirror-state';
import { expect, test } from 'vitest';
import { doc, h, math, n, p } from '../schema/build';
import { activeStyle, backspaceInEmptyCode, enterInFrontMatter, enterLeavesCode, leaveCode, setStyle, toggleList } from './commands';
import { editorKeys } from './keymap';
import { run, stateAt } from './testing';

const li = (...c: Parameters<typeof p>) => n('list_item', null, p(...c));

test('a paragraph becomes a heading and back, keeping its content', () => {
  const start = stateAt(doc(p('abc', math('x'))), 'abc');
  const heading = run(start, setStyle('heading2'));
  expect(heading.doc.eq(doc(h(2, null, 'abc', math('x'))))).toBe(true);
  expect(activeStyle(heading)).toBe('heading2');
  expect(run(heading, setStyle('body')).doc.eq(start.doc)).toBe(true);
});

test('the title style moves the text to the top of the document', () => {
  expect(run(stateAt(doc(p('one'), p('two')), 'two'), setStyle('title')).doc.eq(doc(n('title', null, 'two'), p('one')))).toBe(true);
});

test('front matter keeps its order whichever way it is added', () => {
  const s = run(stateAt(doc(n('authors', null, 'Ada'), p('T'), p('x')), 'T'), setStyle('title'));
  expect(s.doc.eq(doc(n('title', null, 'T'), n('authors', null, 'Ada'), p('x')))).toBe(true);
});

test('an empty title is replaced, a written one is not', () => {
  expect(run(stateAt(doc(n('title', null), p('T'), p('x')), 'T'), setStyle('title')).doc.eq(doc(n('title', null, 'T'), p('x')))).toBe(true);
  expect(setStyle('title')(stateAt(doc(n('title', null, 'Old'), p('T')), 'T'))).toBe(false);
});

test('the only paragraph can become the title; an empty one follows', () => {
  expect(run(stateAt(doc(p('T')), 'T'), setStyle('title')).doc.eq(doc(n('title', null, 'T'), p()))).toBe(true);
});

test('a title turned into body text goes below the other front matter', () => {
  const s = run(stateAt(doc(n('title', null, 'T'), n('subtitle', null, 'S'), p('x')), 'T'), setStyle('body'));
  expect(s.doc.eq(doc(n('subtitle', null, 'S'), p('T'), p('x')))).toBe(true);
});

test('abstract, quote and code', () => {
  const s = stateAt(doc(p('a'), p('x')), 'a');
  expect(run(s, setStyle('abstract')).doc.eq(doc(n('abstract', null, p('a')), p('x')))).toBe(true);
  const quoted = run(s, setStyle('quote'));
  expect(quoted.doc.eq(doc(n('quote', null, p('a')), p('x')))).toBe(true);
  expect(activeStyle(quoted)).toBe('quote');
  expect(run(quoted, setStyle('body')).doc.eq(s.doc)).toBe(true);
  expect(run(s, setStyle('code')).doc.eq(doc(n('code_block', null, 'a'), p('x')))).toBe(true);
});

test('code keeps formulas as their source', () => {
  expect(run(stateAt(doc(p('a ', math('x^2'))), 'a '), setStyle('code')).doc.eq(doc(n('code_block', null, 'a $x^2$')))).toBe(true);
});

test('lists switch on, change kind and switch off', () => {
  const s = stateAt(doc(p('a')), 'a');
  const bullets = run(s, toggleList('bullet_list'));
  expect(bullets.doc.eq(doc(n('bullet_list', null, li('a'))))).toBe(true);
  const numbers = run(bullets, toggleList('ordered_list'));
  expect(numbers.doc.eq(doc(n('ordered_list', null, li('a'))))).toBe(true);
  expect(run(numbers, toggleList('ordered_list')).doc.eq(s.doc)).toBe(true);
});

test('a heading can become a list item', () => {
  expect(run(stateAt(doc(h(1, null, 'a')), 'a'), toggleList('bullet_list')).doc.eq(doc(n('bullet_list', null, li('a'))))).toBe(true);
});

test('code is refused where it would throw a footnote away', () => {
  expect(setStyle('code')(stateAt(doc(p('a', n('footnote', null, 'note'))), 'a'))).toBe(false);
});

test('part of an abstract can become body text', () => {
  const s = run(stateAt(doc(n('abstract', null, p('one'), p('two')), p('x')), 'one'), setStyle('body'));
  expect(s.doc.eq(doc(n('abstract', null, p('two')), p('one'), p('x')))).toBe(true);
});

test('a nested list item can become a heading', () => {
  const s = stateAt(doc(n('bullet_list', null, n('list_item', null, p('a'), n('bullet_list', null, li('b'))))), 'b');
  expect(run(s, setStyle('heading1')).doc.eq(doc(n('bullet_list', null, li('a')), h(1, null, 'b')))).toBe(true);
});

test('the cursor stays at the same place in the text', () => {
  const s = run(stateAt(doc(p('one'), p('two')), 'tw'), setStyle('title'));
  expect(s.selection.$from.parent.type.name).toBe('title');
  expect(s.selection.$from.parentOffset).toBe(2);
});

test('Return in the title goes to the next line of the document', () => {
  const s = run(stateAt(doc(n('title', null, 'T'), p(), p('x')), 'T'), enterInFrontMatter);
  expect(s.doc.childCount).toBe(3);
  expect(s.selection.$from.index(0)).toBe(1);
  const split = run(stateAt(doc(n('title', null, 'ab'), p('x')), 'a'), enterInFrontMatter);
  expect(split.doc.eq(doc(n('title', null, 'a'), p('b'), p('x')))).toBe(true);
});

const code = (text?: string, language = '') => n('code_block', { language }, ...(text ? [text] : []));

test('a style only takes the selected lines out of a code box', () => {
  const box = doc(code('one\ntwo\nthree\nfour', 'r'), p('x'));
  const s = run(stateAt(box, 'wo\nthr', [], true), setStyle('body'));
  expect(s.doc.eq(doc(code('one', 'r'), p('two'), p('three'), code('four', 'r'), p('x')))).toBe(true);
  expect(s.doc.textBetween(s.selection.from, s.selection.to, '|')).toBe('wo|thr');
  expect(run(stateAt(box, 'thr'), setStyle('heading1')).doc.eq(doc(code('one\ntwo', 'r'), h(1, null, 'three'), code('four', 'r'), p('x')))).toBe(true);
  expect(run(stateAt(box, 'one\ntwo', [], true), toggleList('bullet_list')).doc.eq(doc(n('bullet_list', null, li('one'), li('two')), code('three\nfour', 'r'), p('x')))).toBe(true);
  expect(run(stateAt(box, 'one\ntwo\nthree\nfour', [], true), setStyle('quote')).doc.firstChild!.childCount).toBe(4);
  expect(run(stateAt(box, 'one'), setStyle('title')).doc.eq(doc(n('title', null, 'one'), code('two\nthree\nfour', 'r'), p('x')))).toBe(true);
});

test('a line the selection only touches stays in the box', () => {
  const s = run(stateAt(doc(code('one\ntwo\nthree')), 'two\n', [], true), setStyle('body'));
  expect(s.doc.eq(doc(code('one'), p('two'), code('three')))).toBe(true);
});

test('choosing a style on the empty last line ends the box', () => {
  const s = run(stateAt(doc(code('one\n\n')), 'one\n\n'), setStyle('body'));
  expect(s.doc.eq(doc(code('one'), p()))).toBe(true);
  expect(s.selection.$from.index(0)).toBe(1);
});

test('code in a list item leaves the box but not the list', () => {
  const item = (...rest: Parameters<typeof doc>) => doc(n('bullet_list', null, n('list_item', null, p('a'), ...rest)));
  expect(run(stateAt(item(code('b\nc')), 'c'), setStyle('body')).doc.eq(item(code('b'), p('c')))).toBe(true);
});

test('several paragraphs become one code box', () => {
  const s = stateAt(doc(p('a'), p('b'), p('c')), 'a');
  const all = s.apply(s.tr.setSelection(TextSelection.create(s.doc, 1, 8)));
  expect(run(all, setStyle('code')).doc.eq(doc(code('a\nb\nc')))).toBe(true);
  expect(run(run(all, setStyle('code')), setStyle('body')).doc.childCount).toBe(3);
});

test('Return on a second empty line leaves the box, one empty line doesn’t', () => {
  expect(enterLeavesCode(stateAt(doc(code('one\n')), 'one\n'))).toBe(false);
  const s = run(stateAt(doc(code('one\n\n'), p('x')), 'one\n\n'), enterLeavesCode);
  expect(s.doc.eq(doc(code('one'), p(), p('x')))).toBe(true);
  expect(s.selection.$from.index(0)).toBe(1);
});

test('leaving a box goes to the empty line below it, or makes one', () => {
  const there = run(stateAt(doc(code('one'), p(), p('x')), 'on'), leaveCode);
  expect([there.doc.childCount, there.selection.$from.index(0)]).toEqual([3, 1]);
  const made = run(stateAt(doc(code('one'), p('x')), 'on'), leaveCode);
  expect([made.doc.childCount, made.selection.$from.index(0)]).toEqual([3, 1]);
});

test('Backspace in an empty box turns it into text', () => {
  const s = EditorState.create({ doc: doc(code()), selection: TextSelection.create(doc(code()), 1) });
  expect(run(s, backspaceInEmptyCode).doc.eq(doc(p()))).toBe(true);
});

test('Tab moves the first line in, Shift+Tab and Backspace take that back', () => {
  const indents = (state: EditorState) => state.doc.children.map((node) => node.attrs.indent);
  const given = stateAt(doc(p('one'), p('two')), 'two');
  const start = given.apply(given.tr.setSelection(TextSelection.create(given.doc, 6)));
  const moved = run(start, editorKeys.Tab!);
  expect(indents(moved)).toEqual([null, true]);
  expect(indents(run(moved, editorKeys['Shift-Tab']!))).toEqual([null, null]);
  const back = run(moved, editorKeys.Backspace!);
  expect(indents(back)).toEqual([null, null]);
  expect(back.doc.childCount).toBe(2);
  // Without one, it is the settings' indent that goes.
  expect(indents(run(start, editorKeys['Shift-Tab']!))).toEqual([null, false]);
  // In the middle of a line nothing happens, and the next paragraph starts as usual.
  const middle = moved.apply(moved.tr.setSelection(TextSelection.create(moved.doc, 9)));
  expect(indents(run(run(middle, editorKeys.Tab!), editorKeys.Enter!))).toEqual([null, true, null]);
});

test('Tab indents the selected lines of code, and Shift+Tab takes that back', () => {
  const start = stateAt(doc(n('code_block', null, 'one\n  two\nthree')), 'one\n  two', [], true);
  const inside = run(start, editorKeys.Tab!);
  expect(inside.doc.textContent).toBe('    one\n      two\nthree');
  const out = run(inside, editorKeys['Shift-Tab']!);
  expect(out.doc.textContent).toBe('one\n  two\nthree');
  expect(run(out, editorKeys['Shift-Tab']!).doc.textContent).toBe('one\ntwo\nthree');
  const at = stateAt(doc(n('code_block', null, 'ab')), 'a');
  expect(run(at, editorKeys.Tab!).doc.textContent).toBe('a    b');
});

test('a line in the middle of an abstract ends it there', () => {
  const start = stateAt(doc(n('abstract', null, p('one'), p('Introduction'), p('two')), p('x')), 'Introduction');
  expect(run(start, setStyle('heading1')).doc.toString()).toBe('doc(abstract(paragraph("one")), heading("Introduction"), paragraph("two"), paragraph("x"))');
  expect(run(start, setStyle('body')).doc.toString()).toBe('doc(abstract(paragraph("one")), paragraph("Introduction"), paragraph("two"), paragraph("x"))');
});
