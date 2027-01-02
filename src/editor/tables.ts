import type { Node } from 'prosemirror-model';
import { NodeSelection, Selection, TextSelection, type Command, type EditorState } from 'prosemirror-state';
import { CellSelection, TableMap, columnIsHeader, isInTable, mergeCells, rowIsHeader, selectedRect } from 'prosemirror-tables';

type Line = 'row' | 'column';
export type Align = 'left' | 'center' | 'right';

/** Every cell of a table once: where it starts in the table, and the lines it covers. */
function cellsOf(table: Node, map: TableMap) {
  return [...new Set(map.map)].map((pos) => ({ pos, node: table.nodeAt(pos)!, ...map.findCell(pos) }));
}

/** Where the lines go when those from `start` to `end` change places with the one before or after them. */
function newPlaces(start: number, end: number, by: 1 | -1, count: number): number[] {
  const neighbour = by > 0 ? end : start - 1;
  return Array.from({ length: count }, (_, i) => (i === neighbour ? i - by * (end - start) : i >= start && i < end ? i + by : i));
}

/** Moves the rows or columns with the cursor by one place. Merged cells stay whole, and the header stays where it is. */
export const moveLine = (what: Line, by: 1 | -1): Command => (state, dispatch) => {
  if (!isInTable(state)) return false;
  const { table, map, tableStart, top, bottom, left, right } = selectedRect(state);
  const isRow = what === 'row';
  const [start, end, count] = isRow ? [top, bottom, map.height] : [left, right, map.width];
  if (by > 0 ? end >= count : start <= 0) return false;
  const isHeader = (line: number) => (isRow ? rowIsHeader : columnIsHeader)(map, table, line);
  // Only the two lines that meet count: that one is a header and the other is not.
  if (isHeader(by > 0 ? start : start - 1) !== isHeader(by > 0 ? end : start)) return false;

  const places = newPlaces(start, end, by, count);
  const cells = cellsOf(table, map).map((cell) => {
    const lines = places.slice(isRow ? cell.top : cell.left, isRow ? cell.bottom : cell.right);
    const first = Math.min(...lines);
    return {
      ...cell,
      row: isRow ? first : cell.top,
      column: isRow ? cell.left : first,
      // A tall cell belongs to its first row, so that one has to stay the first.
      isWhole: Math.max(...lines) - first === lines.length - 1 && (!isRow || lines[0] === first),
    };
  });
  if (!cells.every((cell) => cell.isWhole)) return false;
  if (!dispatch) return true;

  const moved = table.type.create(table.attrs, Array.from({ length: map.height }, (_, row) => {
    const old = table.child(isRow ? places.indexOf(row) : row);
    return old.type.create(old.attrs, cells.filter((cell) => cell.row === row).sort((a, b) => a.column - b.column).map((cell) => cell.node));
  }));
  const tr = state.tr.replaceWith(tableStart - 1, tableStart - 1 + table.nodeSize, moved);
  const newMap = TableMap.get(moved);
  /** The same place in the same cell. */
  const follow = (pos: number) => {
    const cell = cells.find((each) => pos >= tableStart + each.pos && pos < tableStart + each.pos + each.node.nodeSize)!;
    return pos - cell.pos + newMap.map[cell.row * map.width + cell.column]!;
  };
  const { selection } = state;
  tr.setSelection(
    selection instanceof CellSelection ? CellSelection.create(tr.doc, follow(selection.$anchorCell.pos), follow(selection.$headCell.pos))
    : selection instanceof NodeSelection ? NodeSelection.create(tr.doc, follow(selection.from))
    : TextSelection.create(tr.doc, follow(selection.anchor), follow(selection.head)),
  );
  dispatch(tr.scrollIntoView());
  return true;
};

/** The cells that aligning is about: the selected ones, or the column with the cursor, as numbers are aligned in whole columns. */
function cellsToAlign(state: EditorState) {
  const { table, map, tableStart, top, bottom, left, right } = selectedRect(state);
  const isSelected = state.selection instanceof CellSelection;
  return cellsOf(table, map)
    .filter((cell) => cell.left < right && cell.right > left && (!isSelected || (cell.top < bottom && cell.bottom > top)))
    .map(({ pos, node }) => ({ pos: tableStart + pos, node }));
}

export const alignCells = (align: Align): Command => (state, dispatch) => {
  if (!isInTable(state)) return false;
  if (!dispatch) return true;
  const tr = state.tr;
  for (const { pos } of cellsToAlign(state)) tr.setNodeAttribute(pos, 'align', align);
  dispatch(tr);
  return true;
};

export const isAligned = (align: Align) => (state: EditorState): boolean => isInTable(state) && cellsToAlign(state).every(({ node }) => node.attrs.align === align);

/** Merges the cell with its neighbour. Selecting both first is hard with a finger. */
export const mergeWith = (where: 'right' | 'below'): Command => (state, dispatch) => {
  if (!isInTable(state) || state.selection instanceof CellSelection) return false;
  const { map, tableStart, top, bottom, left, right } = selectedRect(state);
  const [row, column] = where === 'right' ? [top, right] : [bottom, left];
  if (row >= map.height || column >= map.width) return false;
  const own = map.map[top * map.width + left]!;
  const other = map.map[row * map.width + column]!;
  const next = map.findCell(other);
  if (where === 'right' ? next.top !== top || next.bottom !== bottom : next.left !== left || next.right !== right) return false;
  const both = state.apply(state.tr.setSelection(CellSelection.create(state.doc, tableStart + own, tableStart + other)));
  return mergeCells(both, dispatch && ((merged) => {
    const tr = state.tr;
    for (const step of merged.steps) tr.step(step);
    // Everything before the cursor is as it was: the neighbour's text comes after that of the cell.
    dispatch(tr.setSelection(Selection.near(tr.doc.resolve(state.selection.to), -1)).scrollIntoView());
  }));
};
