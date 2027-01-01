import { GapCursor } from 'prosemirror-gapcursor';
import { history, redo, undo } from 'prosemirror-history';
import { EditorState, NodeSelection, TextSelection } from 'prosemirror-state';
import { describe, expect, test } from 'vitest';
import { doc, equation, footnote, math, p, ref, t } from '../schema/build';
import { closeMath, insertMath, mathField, mathFieldKey, openMath, updateMath } from './mathField';
import { run, stateAt, type } from './testing';

const plugins = () => [history(), mathField()];
const at = (d: ReturnType<typeof doc>, text: string, select = false) => stateAt(d, text, plugins(), select);

test('a new formula opens, updates live, and is one undo step', () => {
  const start = at(doc(p('ab')), 'a');
  let s = run(start, insertMath('inline'));
  expect(mathFieldKey.getState(s)).toMatchObject({ pos: 2 });
  for (const latex of ['x', 'x^', 'x^2']) s = run(s, updateMath(latex));
  expect(s.doc.eq(doc(p('a', math('x^2'), 'b')))).toBe(true);
  s = run(s, closeMath('after'));
  expect(mathFieldKey.getState(s)!.pos).toBeNull();
  expect(s.selection.from).toBe(3);
  const undone = run(s, undo);
  expect(undone.doc.eq(start.doc)).toBe(true);
  expect(run(undone, redo).doc.eq(s.doc)).toBe(true);
});

test('editing an existing formula is one undo step back to what it was', () => {
  const start = at(doc(p('a', math('x'), 'b')), 'a');
  let s = run(start, openMath(2));
  s = run(run(s, updateMath('xy')), updateMath('xyz'));
  s = run(s, closeMath('before'));
  expect(s.selection.from).toBe(2);
  expect(run(s, undo).doc.eq(start.doc)).toBe(true);
});

test('selected text becomes the formula', () => {
  const s = run(at(doc(p('let a+b be')), 'a+b', true), insertMath('inline'));
  expect(s.doc.eq(doc(p('let ', math('a+b'), ' be')))).toBe(true);
});

test('a formula left empty disappears', () => {
  const s = run(run(at(doc(p('ab')), 'a'), insertMath('inline')), closeMath('after'));
  expect(s.doc.eq(doc(p('ab')))).toBe(true);
});

test('a display equation replaces an empty line, otherwise it splits the text', () => {
  const d = doc(p('ab'));
  expect(run(at(d, 'a'), insertMath('display')).doc.eq(doc(p('a'), equation(null, ''), p('b')))).toBe(true);
  expect(run(at(d, 'ab'), insertMath('display')).doc.eq(doc(p('ab'), equation(null, ''), p()))).toBe(true);
  const empty = doc(p('x'), p(), p('y'));
  const onEmptyLine = EditorState.create({ doc: empty, plugins: plugins(), selection: TextSelection.create(empty, 4) });
  expect(run(onEmptyLine, insertMath('display')).doc.eq(doc(p('x'), equation(null, ''), p('y')))).toBe(true);
});

test('leaving a display equation goes on in the text below', () => {
  let s = run(run(at(doc(p('ab')), 'ab'), insertMath('display')), updateMath('x'));
  s = run(s, closeMath('after'));
  expect(s.selection.$from.parent.type.name).toBe('paragraph');
  expect(s.selection.$from.index(0)).toBe(2);
});

test('the field closes by itself when its formula is deleted', () => {
  const s = run(at(doc(p('a', math('x'), 'b')), 'a'), openMath(2));
  expect(mathFieldKey.getState(s.apply(s.tr.delete(1, 4)))!.pos).toBeNull();
});

test('text added above moves the field along', () => {
  const s = run(at(doc(p('a', math('x'))), 'a'), openMath(2));
  expect(mathFieldKey.getState(s.apply(s.tr.insertText('zz', 1)))!.pos).toBe(4);
});

test('the selected formula is the one being edited', () => {
  const s = run(at(doc(p('a', math('x'))), 'a'), openMath(2));
  expect(s.selection).toBeInstanceOf(NodeSelection);
});

describe('leaving an equation that another equation follows', () => {
  const open = () => run(at(doc(p('a'), equation(null, 'x'), equation(null, 'y')), 'a'), openMath(3));
  test('Return makes a line for text between them', () => {
    const s = type(run(open(), closeMath('next')), 'so');
    expect(s.doc.children.map((n) => n.type.name)).toEqual(['paragraph', 'math_block', 'paragraph', 'math_block']);
    expect(s.doc.child(2).textContent).toBe('so');
    expect(s.doc.child(3).attrs.latex).toBe('y');
  });
  test('moving out with an arrow changes nothing and selects neither', () => {
    const s = run(open(), closeMath('after'));
    expect(s.doc.childCount).toBe(3);
    expect(s.selection).toBeInstanceOf(GapCursor);
  });
});

test('a formula written in italic text is followed by italic text', () => {
  const s = run(run(run(at(doc(p(t('ab', 'italic'))), 'a'), insertMath('inline')), updateMath('x')), closeMath('after'));
  expect(type(s, 'c').doc.toString()).toBe('doc(paragraph(italic("a"), italic(math_inline), italic("cb")))');
});

test('a selected formula is opened, never replaced by an empty one', () => {
  const d = doc(p('a', math('x'), 'b'));
  const s = run(EditorState.create({ doc: d, plugins: plugins(), selection: NodeSelection.create(d, 2) }), insertMath('inline'));
  expect(s.doc.eq(d)).toBe(true);
  expect(mathFieldKey.getState(s)!.pos).toBe(2);
});

test('formulas inside selected text stay, and nothing else is ever lost', () => {
  const mixed = doc(p('a', math('x'), 'b'));
  const all = EditorState.create({ doc: mixed, plugins: plugins(), selection: TextSelection.create(mixed, 1, 4) });
  expect(run(all, insertMath('inline')).doc.eq(doc(p(math('axb'))))).toBe(true);
  for (const node of [footnote('note'), ref('e')]) {
    const d = doc(p('a', node, 'b'));
    expect(insertMath('inline')(EditorState.create({ doc: d, plugins: plugins(), selection: TextSelection.create(d, 1, d.content.size - 1) }))).toBe(false);
    expect(insertMath('inline')(EditorState.create({ doc: d, plugins: plugins(), selection: NodeSelection.create(d, 2) }))).toBe(false);
  }
});
