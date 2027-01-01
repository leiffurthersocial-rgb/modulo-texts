import { TextSelection, type EditorState } from 'prosemirror-state';
import { mergeCells, CellSelection } from 'prosemirror-tables';
import { expect, test } from 'vitest';
import { doc, n, p } from '../schema/build';
import { addLine, insertTable } from './insert';
import { run, stateAt, type } from './testing';

const cell = (text: string) => n('table_cell', null, p(text));
const table = () => doc(p('x'), n('table_figure', null, n('caption', null, 'C'), n('table', null, n('table_row', null, cell('a'), cell('b')), n('table_row', null, cell('c'), cell('d')))));
const rows = (state: EditorState) => state.doc.child(1).lastChild!.children.map((row) => row.children.map((each) => each.textContent).join('|'));

test('a new row or column has the cursor, so that the next words go into it', () => {
  const at = (text: string) => stateAt(table(), text);
  expect(rows(type(run(at('a'), addLine('row', 'after')), 'X'))).toEqual(['a|b', 'X|', 'c|d']);
  expect(rows(type(run(at('d'), addLine('row', 'after')), 'X'))).toEqual(['a|b', 'c|d', '|X']);
  expect(rows(type(run(at('c'), addLine('row', 'before')), 'X'))).toEqual(['a|b', 'X|', 'c|d']);
  expect(rows(type(run(at('c'), addLine('column', 'after')), 'X'))).toEqual(['a||b', 'c|X|d']);
  expect(rows(type(run(at('a'), addLine('column', 'before')), 'X'))).toEqual(['X|a|b', '|c|d']);
});

test('a new row next to merged cells is written in as well', () => {
  let state = stateAt(table(), 'a');
  const first = state.selection.$from.before(-1);
  state = state.apply(state.tr.setSelection(CellSelection.create(state.doc, first, first + state.doc.nodeAt(first)!.nodeSize)));
  state = run(run(state, mergeCells), addLine('row', 'after'));
  expect(state.selection).toBeInstanceOf(TextSelection);
  expect(rows(type(state, 'X'))[1]).toBe('X|');
});

test('a table can have any size', () => {
  const state = run(stateAt(doc(p('x')), 'x'), insertTable(2, 5));
  expect(rows(state)).toEqual(['||||', '||||']);
});
