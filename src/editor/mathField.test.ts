import { history, redo, undo } from 'prosemirror-history';
import { EditorState, NodeSelection, TextSelection } from 'prosemirror-state';
import { expect, test } from 'vitest';
import { doc, equation, math, p } from '../schema/build';
import { closeMath, insertMath, mathField, mathFieldKey, openMath, updateMath } from './mathField';
import { run, stateAt } from './testing';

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
