import { NodeSelection, TextSelection, type Command, type EditorState } from 'prosemirror-state';
import { CellSelection, TableMap } from 'prosemirror-tables';
import { expect, test } from 'vitest';
import { doc, n, p } from '../schema/build';
import { editorKeys } from './keymap';
import { alignCells, mergeWith, moveLine } from './tables';
import { run, stateAt, type } from './testing';

type Cell = string | [text: string, attrs: Record<string, unknown>];
const table = (...rows: Cell[][]) => doc(p('x'), n('table_figure', null, n('caption', null, 'C'), n('table', null, ...rows.map((row, r) => n('table_row', null, ...row.map((cell) => {
  const [text, attrs] = typeof cell === 'string' ? [cell, null] : cell;
  return n(r === 0 ? 'table_header' : 'table_cell', attrs, p(text));
}))))));
const small = () => table(['A', 'B', 'C'], ['a', 'b', 'c'], ['d', 'e', 'f'], ['g', 'h', 'i']);
const rows = (state: EditorState) => state.doc.child(1).lastChild!.children.map((row) => row.children.map((cell) => cell.textContent).join(''));
const aligned = (state: EditorState) => state.doc.child(1).lastChild!.children.map((row) => row.children.map((cell) => String(cell.attrs.align)[0]).join(''));
const can = (state: EditorState, command: Command) => command(state);
/** Selects the cells from the one with the first text to the one with the second. */
const cells = (state: EditorState, from: string, to: string) => {
  const at = (text: string) => stateAt(state.doc, text).selection.$from.before(-1);
  return state.apply(state.tr.setSelection(CellSelection.create(state.doc, at(from), at(to))));
};

test('a row moves with the cursor in it', () => {
  const down = run(stateAt(small(), 'b'), moveLine('row', 1));
  expect(rows(down)).toEqual(['ABC', 'def', 'abc', 'ghi']);
  expect(rows(type(down, '!'))).toEqual(['ABC', 'def', 'ab!c', 'ghi']);
  expect(rows(run(down, moveLine('row', -1)))).toEqual(['ABC', 'abc', 'def', 'ghi']);
});

test('a column moves with its heading and the cursor', () => {
  const right = run(stateAt(small(), 'd'), moveLine('column', 1));
  expect(rows(right)).toEqual(['BAC', 'bac', 'edf', 'hgi']);
  expect(rows(type(right, '!'))[2]).toBe('ed!f');
  expect(rows(run(right, moveLine('column', -1)))).toEqual(rows(stateAt(small(), 'd')));
});

test('selected text in a cell stays selected', () => {
  const state = run(stateAt(small(), 'e', [], true), moveLine('row', -1));
  expect(state.selection).toBeInstanceOf(TextSelection);
  expect(state.doc.textBetween(state.selection.from, state.selection.to)).toBe('e');
});

test('several selected rows move together and stay selected', () => {
  const state = run(cells(stateAt(small(), 'a'), 'a', 'f'), moveLine('row', 1));
  expect(rows(state)).toEqual(['ABC', 'ghi', 'abc', 'def']);
  expect(state.selection).toBeInstanceOf(CellSelection);
  expect(rows(run(state, moveLine('row', -1)))).toEqual(['ABC', 'abc', 'def', 'ghi']);
});

test('nothing moves out of the table, or past the header row', () => {
  expect(can(stateAt(small(), 'a'), moveLine('row', -1))).toBe(false);
  expect(can(stateAt(small(), 'B'), moveLine('row', 1))).toBe(false);
  expect(can(stateAt(small(), 'h'), moveLine('row', 1))).toBe(false);
  expect(can(stateAt(small(), 'a'), moveLine('column', -1))).toBe(false);
  expect(can(stateAt(small(), 'c'), moveLine('column', 1))).toBe(false);
  expect(can(stateAt(small(), 'x'), moveLine('row', 1))).toBe(false);
});

test('merged cells are never torn apart', () => {
  // "AB" lies over the first two columns, "ad" beside the first two ordinary rows.
  const merged = () => table([['AB', { colspan: 2 }], 'C'], ['a', 'b', 'c'], ['d', 'e', 'f']);
  expect(rows(run(stateAt(merged(), 'a'), moveLine('column', 1)))).toEqual(['ABC', 'bac', 'edf']);
  expect(can(stateAt(merged(), 'b'), moveLine('column', 1))).toBe(false);
  expect(rows(run(stateAt(merged(), 'AB'), moveLine('column', 1)))).toEqual(['CAB', 'cab', 'fde']);
  const tall = () => table(['A', 'B'], [['ad', { rowspan: 2 }], 'b'], ['e'], ['g', 'h']);
  expect(can(stateAt(tall(), 'b'), moveLine('row', 1))).toBe(false);
  expect(can(stateAt(tall(), 'h'), moveLine('row', -1))).toBe(false);
  expect(rows(run(stateAt(tall(), 'ad'), moveLine('row', 1)))).toEqual(['AB', 'gh', 'adb', 'e']);
  expect(rows(run(stateAt(tall(), 'h'), moveLine('column', -1)))).toEqual(['BA', 'bad', 'e', 'hg']);
});

test('aligning means the whole column, unless cells are selected', () => {
  expect(aligned(run(stateAt(small(), 'e'), alignCells('right')))).toEqual(['lrl', 'lrl', 'lrl', 'lrl']);
  expect(aligned(run(cells(stateAt(small(), 'a'), 'b', 'f'), alignCells('center')))).toEqual(['lll', 'lcc', 'lcc', 'lll']);
  expect(can(stateAt(small(), 'x'), alignCells('right'))).toBe(false);
});

test('a cell merges with the one on its right or below, and the cursor stays in it', () => {
  const wide = run(stateAt(small(), 'a'), mergeWith('right'));
  expect(rows(wide)).toEqual(['ABC', 'abc', 'def', 'ghi']);
  expect(wide.doc.child(1).lastChild!.child(1).childCount).toBe(2);
  expect(wide.selection).toBeInstanceOf(TextSelection);
  expect(rows(type(wide, '!'))[1]).toBe('a!bc');
  expect(run(wide, mergeWith('right')).doc.child(1).lastChild!.child(1).childCount).toBe(1);
  expect(rows(run(stateAt(small(), 'a'), mergeWith('below')))).toEqual(['ABC', 'adbc', 'ef', 'ghi']);
  expect(can(stateAt(small(), 'c'), mergeWith('right'))).toBe(false);
  expect(can(stateAt(small(), 'g'), mergeWith('below'))).toBe(false);
  // The neighbour is taller, so the two don't make a rectangle.
  expect(can(stateAt(table(['A', 'B'], ['a', ['be', { rowspan: 2 }]], ['d']), 'a'), mergeWith('right'))).toBe(false);
});

test('Cmd+Return in a table goes on in a new row', () => {
  expect(rows(type(run(stateAt(small(), 'e'), editorKeys['Mod-Enter']!), '!'))).toEqual(['ABC', 'abc', 'def', '!', 'ghi']);
});

test('a formula selected in a cell moves with its row', () => {
  const start = stateAt(doc(p('x'), n('table_figure', null, n('caption', null), n('table', null, n('table_row', null, n('table_cell', null, p('a'))), n('table_row', null, n('table_cell', null, p('b', n('math_inline', { latex: 'x' }))))))), 'b');
  const state = run(start.apply(start.tr.setSelection(NodeSelection.create(start.doc, start.selection.from))), moveLine('row', -1));
  expect((state.selection as NodeSelection).node.type.name).toBe('math_inline');
});

test('whatever is merged, a move gives a sound table, and the move back gives the old one', () => {
  let seed = 7;
  const random = (below: number) => (seed = (seed * 48271) % 2147483647) % below;
  let moves = 0;
  for (let round = 0; round < 400; round++) {
    const [height, width] = [2 + random(4), 2 + random(4)];
    let state = stateAt(table(...Array.from({ length: height }, (_, r) => Array.from({ length: width }, (_, c) => `<${r}${c}>`))), '<00>');
    const visit = () => {
      const all = rows(state).join('').match(/<\d\d>/g)!;
      state = stateAt(state.doc, all[random(all.length)]!);
    };
    for (let n = random(4); n > 0; n--) {
      visit();
      mergeWith(random(2) ? 'right' : 'below')(state, (tr) => (state = state.apply(tr)));
    }
    visit();
    const before = state;
    const [what, by] = [random(2) ? 'row' as const : 'column' as const, random(2) ? 1 as const : -1 as const];
    if (!moveLine(what, by)(state, (tr) => (state = state.apply(tr)))) continue;
    moves++;
    state.doc.check();
    const moved = state.doc.child(1).lastChild!;
    expect(TableMap.get(moved).problems).toBeNull();
    expect(rows(state).join('').match(/<\d\d>/g)!.sort()).toEqual(rows(before).join('').match(/<\d\d>/g)!.sort());
    const cell = (each: EditorState) => each.selection.$from.node(-1).textContent;
    expect(cell(state)).toBe(cell(before));
    const back = run(state, moveLine(what, by > 0 ? -1 : 1));
    // Past a taller or wider neighbour the way back can differ, but the text stays.
    if (!/rowspan":[2-9]|colspan":[2-9]/.test(JSON.stringify(before.doc.toJSON()))) expect(back.doc.eq(before.doc)).toBe(true);
  }
  expect(moves).toBeGreaterThan(100);
});
