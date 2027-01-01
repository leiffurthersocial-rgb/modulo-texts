import { expect, test } from 'vitest';
import { doc, h, math, n, p } from '../schema/build';
import { activeStyle, enterInFrontMatter, setStyle, toggleList } from './commands';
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
