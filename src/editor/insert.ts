import type { Node } from 'prosemirror-model';
import { NodeSelection, Selection, TextSelection, type Command, type EditorState } from 'prosemirror-state';
import { FRONT_MATTER, isSafeLink, schema } from '../schema/schema';
import { TableMap, addColumnAfter, addColumnBefore, addRowAfter, addRowBefore, deleteColumn, deleteRow, isInTable, selectedRect, toggleHeader } from 'prosemirror-tables';
import { GapCursor } from 'prosemirror-gapcursor';
import { marksForNode, openMath } from './mathField';

const { nodes, marks } = schema;
const isFront = (node: Node) => (FRONT_MATTER as readonly string[]).includes(node.type.name);

/** Where a new block goes: in place of an empty line, otherwise below the current top-level block. */
function blockSlot(state: EditorState): { from: number; to: number } {
  const { doc, selection } = state;
  const { $to } = selection;
  let end = $to.depth ? $to.after(1) : selection.to;
  let front = 0;
  doc.forEach((node, offset) => {
    if (isFront(node)) front = offset + node.nodeSize;
  });
  end = Math.max(end, front);
  const isEmptyLine = $to.depth === 1 && $to.parent.type === nodes.paragraph && $to.parent.childCount === 0;
  return { from: isEmptyLine ? $to.before(1) : end, to: end };
}

/** Inserts a block and, if it comes last, a line below it to go on writing. */
export function insertNode(node: Node, cursor: 'inside' | 'after'): Command {
  return (state, dispatch) => {
    if (state.doc.type !== nodes.doc) return false; // A footnote.
    if (!dispatch) return true;
    const { from, to } = blockSlot(state);
    const last = to >= state.doc.content.size;
    const tr = state.tr.replaceWith(from, to, last ? [node, nodes.paragraph!.create()] : node);
    const near = cursor === 'inside' ? from : from + node.nodeSize;
    dispatch(tr.setSelection(Selection.near(tr.doc.resolve(near), 1)).scrollIntoView());
    return true;
  };
}

export const insertBlock = (name: 'toc' | 'page_break' | 'bibliography'): Command => insertNode(nodes[name]!.create(), 'after');

export function insertTable(rows: number, columns: number): Command {
  const cell = (type: string) => nodes[type]!.create(null, nodes.paragraph!.create());
  const row = (type: string) => nodes.table_row!.create(null, Array.from({ length: columns }, () => cell(type)));
  const table = nodes.table!.create(null, Array.from({ length: rows }, (_, i) => row(i === 0 ? 'table_header' : 'table_cell')));
  const figure = nodes.table_figure!.create(null, [nodes.caption!.create(), table]);
  return (state, dispatch) => {
    if (state.doc.type !== nodes.doc) return false;
    const { from } = blockSlot(state);
    return insertNode(figure, 'after')(state, dispatch && ((tr) => {
      // Past the figure, the empty caption, the table, the row and the cell, into the first paragraph.
      dispatch(tr.setSelection(TextSelection.create(tr.doc, from + 7)));
    }));
  };
}

export const insertFigure = (attrs: { asset: string; width: number }): Command =>
  insertNode(nodes.figure!.create(attrs, nodes.caption!.create()), 'inside');

/** Puts a picture into the selected figure, in place of the one that is missing. */
export const fillFigure = (attrs: { asset: string; width: number }): Command => (state, dispatch) => {
  const { selection } = state;
  const found = currentFigure(state);
  if (!found || found.node.type !== nodes.figure) return false;
  const tr = state.tr.setNodeAttribute(found.pos, 'asset', attrs.asset);
  // The description was of the old picture.
  if (found.node.attrs.asset) tr.setNodeAttribute(found.pos, 'alt', '');
  dispatch?.(tr.setSelection(Selection.fromJSON(tr.doc, selection.toJSON())));
  return true;
};

function insertInline(node: Node): Command {
  return (state, dispatch) => {
    const { $from, $to, to } = state.selection;
    if (!$from.sameParent($to) || !$to.parent.canReplaceWith($to.index(), $to.index(), node.type)) return false;
    const tr = state.tr.insert(to, node.mark(marksForNode(state)));
    dispatch?.(tr.setSelection(TextSelection.create(tr.doc, to + node.nodeSize)).scrollIntoView());
    return true;
  };
}

export const insertReference = (target: string): Command => insertInline(nodes.cross_ref!.create({ target }));
/** Cites a source. The list of sources comes with the first citation, see plugins/sourceList.ts. */
export const insertCitation = (key: string): Command => insertInline(nodes.citation!.create({ key }));

/** Adds an empty footnote after the selection and selects it, which opens it for writing. */
export const insertFootnote: Command = (state, dispatch) => {
  const { to } = state.selection;
  return insertInline(nodes.footnote!.create())(state, dispatch && ((tr) => dispatch(tr.setSelection(NodeSelection.create(tr.doc, to)))));
};

/** The link around the cursor, or the selection. */
export function linkRange(state: EditorState): { from: number; to: number; href: string } | null {
  const { $from, from, to, empty } = state.selection;
  const mark = marks.link!.isInSet($from.marks()) ?? marks.link!.isInSet($from.nodeAfter?.marks ?? []);
  if (!mark) return empty ? null : { from, to, href: '' };
  if (!empty) return { from, to, href: String(mark.attrs.href) };
  let index = $from.index();
  const parent = $from.parent;
  if (index >= parent.childCount || !mark.isInSet(parent.child(index).marks)) index--;
  let first = index;
  let last = index + 1;
  while (first > 0 && mark.isInSet(parent.child(first - 1).marks)) first--;
  while (last < parent.childCount && mark.isInSet(parent.child(last).marks)) last++;
  const offset = (end: number) => parent.children.slice(0, end).reduce((sum, node) => sum + node.nodeSize, $from.start());
  return { from: offset(first), to: offset(last), href: String(mark.attrs.href) };
}

/** Turns what a person types into an address, or null if it can't be a safe one. */
export function toAddress(input: string): string | null {
  const text = input.trim();
  if (/^[^\s@/:]+@[^\s@/]+\.[^\s@/]+$/.test(text)) return `mailto:${text}`;
  const doi = /^(?:doi:\s*)?(10\.\d{4,9}\/\S+)$/i.exec(text);
  if (/\s/.test(text) && !doi) return null;
  const address = doi ? `https://doi.org/${doi[1]}` : /^[a-z][a-z\d+.-]*:/i.test(text) ? text : `https://${text}`;
  return isSafeLink(address) && URL.canParse(address) ? address : null;
}

/** Links the selection, changes the link at the cursor, or removes it when the address is empty. */
export const setLink = (input: string): Command => (state, dispatch) => {
  const range = linkRange(state);
  if (!range) return false;
  const tr = state.tr.removeMark(range.from, range.to, marks.link);
  if (input.trim()) {
    const href = toAddress(input);
    if (!href) return false;
    tr.addMark(range.from, range.to, marks.link!.create({ href }));
  }
  dispatch?.(tr.scrollIntoView());
  return true;
};

/** Backspace next to a footnote or formula first selects it, so that it is never deleted by accident. */
export const safeBackspace: Command = (state, dispatch) => {
  const { $from, empty } = state.selection;
  const before = $from.nodeBefore;
  if (!empty || !before || !(before.type === nodes.footnote || before.type === nodes.math_inline)) return false;
  dispatch?.(state.tr.setSelection(NodeSelection.create(state.doc, $from.pos - before.nodeSize)));
  return true;
};

export const exitCaption: Command = (state, dispatch) => {
  const { $from } = state.selection;
  if ($from.parent.type !== nodes.caption) return false;
  const after = $from.after(-1);
  const tr = state.tr.insert(after, nodes.paragraph!.create());
  dispatch?.(tr.setSelection(TextSelection.create(tr.doc, after + 1)).scrollIntoView());
  return true;
};

/** The figure or table around the selection. */
export function currentFigure(state: EditorState): { node: Node; pos: number } | null {
  const { selection } = state;
  const isFigure = (node: Node) => node.type === nodes.figure || node.type === nodes.table_figure;
  if (selection instanceof NodeSelection && isFigure(selection.node)) return { node: selection.node, pos: selection.from };
  const { $from } = selection;
  for (let depth = $from.depth; depth > 0; depth--) {
    if (isFigure($from.node(depth))) return { node: $from.node(depth), pos: $from.before(depth) };
  }
  return null;
}

/** Leaves one heading out of the numbering, or takes it back in. */
export const toggleHeadingNumber: Command = (state, dispatch) => {
  const { $from } = state.selection;
  if ($from.parent.type !== nodes.heading) return false;
  dispatch?.(state.tr.setNodeAttribute($from.before(), 'numbered', !$from.parent.attrs.numbered));
  return true;
};

export const removeFigure: Command = (state, dispatch) => {
  const found = currentFigure(state);
  if (!found) return false;
  const { pos, node } = found;
  const $pos = state.doc.resolve(pos);
  const after = state.doc.resolve(pos + node.nodeSize).nodeAfter;
  // The cursor needs text to stand in, before or after. What isn't text would be selected, and typed or pasted over.
  const forward = after?.isTextblock === true;
  const back = !forward && $pos.nodeBefore?.isTextblock === true;
  const tr = forward || back ? state.tr.delete(pos, pos + node.nodeSize) : state.tr.replaceWith(pos, pos + node.nodeSize, nodes.paragraph!.create());
  dispatch?.(tr.setSelection(Selection.near(tr.doc.resolve(pos), back ? -1 : 1)).scrollIntoView());
  return true;
};

/**
 * Typing while a formula, picture or other element is selected. The browser would replace the element with
 * the letter. Instead, a formula opens with the letter added, and anything else is left alone: the letter goes after it.
 */
export const typeOnSelectedNode = (text: string): Command => (state, dispatch) => {
  const { selection } = state;
  if (!(selection instanceof NodeSelection)) return false;
  const { from, to, node } = selection;
  if (node.type === nodes.math_inline || node.type === nodes.math_block) {
    return openMath(from)(state, dispatch && ((tr) =>
      dispatch(tr.setNodeAttribute(from, 'latex', String(node.attrs.latex) + text).setSelection(NodeSelection.create(tr.doc, from)).setMeta('addToHistory', false))));
  }
  const tr = state.tr;
  if (node.isInline) {
    tr.insertText(text, to);
    tr.setSelection(TextSelection.create(tr.doc, to + text.length));
  } else {
    tr.insert(to, nodes.paragraph!.create(null, schema.text(text)));
    tr.setSelection(TextSelection.create(tr.doc, to + 1 + text.length));
  }
  dispatch?.(tr.scrollIntoView());
  return true;
};

/** With the cursor between two blocks, where there is no text, a command gets a new line of its own. */
export const onOwnLine = (command: Command): Command => (state, dispatch, view) => {
  if (!(state.selection instanceof GapCursor)) return command(state, dispatch, view);
  const { from } = state.selection;
  const tr = state.tr.insert(from, nodes.paragraph!.create());
  tr.setSelection(TextSelection.create(tr.doc, from + 1));
  return command(state.apply(tr), dispatch && ((result) => {
    for (const step of result.steps) tr.step(step);
    tr.setSelection(Selection.fromJSON(tr.doc, result.selection.toJSON()));
    for (const [key, value] of Object.entries((result as unknown as { meta: Record<string, unknown> }).meta)) tr.setMeta(key, value);
    dispatch(tr.scrollIntoView());
  }), view);
};

/** Makes the first row a header row, or an ordinary one. */
export const headerRow: Command = toggleHeader('row', { useDeprecatedLogic: false });

const LINES = { row: { before: addRowBefore, after: addRowAfter }, column: { before: addColumnBefore, after: addColumnAfter } };
/** Adds a row or a column and goes on writing in it. */
export const addLine = (what: 'row' | 'column', side: 'before' | 'after'): Command => (state, dispatch) => {
  if (!isInTable(state)) return false;
  const { top, bottom, left, right, tableStart } = selectedRect(state);
  return LINES[what][side](state, dispatch && ((tr) => {
    const map = TableMap.get(tr.doc.nodeAt(tableStart - 1)!);
    const row = what === 'column' || side === 'before' ? top : bottom;
    const column = what === 'row' || side === 'before' ? left : right;
    dispatch(tr.setSelection(Selection.near(tr.doc.resolve(tableStart + map.map[row * map.width + column]! + 1), 1)).scrollIntoView());
  }));
};

/** A table keeps at least one row and one column. To remove all of it, there is "Delete table". */
const keepSome = (command: Command, all: (rect: ReturnType<typeof selectedRect>) => boolean): Command => (state, dispatch) =>
  isInTable(state) && !all(selectedRect(state)) && command(state, dispatch);
export const removeRow = keepSome(deleteRow, ({ top, bottom, map }) => top === 0 && bottom === map.height);
export const removeColumn = keepSome(deleteColumn, ({ left, right, map }) => left === 0 && right === map.width);

/** Numbers the selected equation, or stops numbering it. */
export const toggleNumbered: Command = (state, dispatch) => {
  const { selection } = state;
  if (!(selection instanceof NodeSelection) || selection.node.type !== nodes.math_block) return false;
  const tr = state.tr.setNodeAttribute(selection.from, 'numbered', !selection.node.attrs.numbered);
  dispatch?.(tr.setSelection(NodeSelection.create(tr.doc, selection.from)));
  return true;
};

export const setFigureWidth = (width: number): Command => (state, dispatch) => {
  const found = currentFigure(state);
  if (!found || found.node.type !== nodes.figure) return false;
  dispatch?.(state.tr.setNodeAttribute(found.pos, 'width', width));
  return true;
};

/** Describes the picture for people who can't see it. */
export const setDescription = (alt: string): Command => (state, dispatch) => {
  const found = currentFigure(state);
  if (!found || found.node.type !== nodes.figure) return false;
  dispatch?.(state.tr.setNodeAttribute(found.pos, 'alt', alt.trim()));
  return true;
};
