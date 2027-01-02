import { Fragment, Slice, type Node } from 'prosemirror-model';
import { TextSelection, type EditorState, type Transaction } from 'prosemirror-state';
import { schema } from '../schema/schema';

const { nodes } = schema;

/**
 * Pastes several lines so that each keeps its own style, and so does the line they are pasted into. Left to itself,
 * the editor would pour the first one into the line at the cursor: a paragraph moved in front of a heading would become
 * a heading. Null where the usual way is right.
 */
export function pasteBlocks(state: EditorState, slice: Slice): Transaction | null {
  const { $from, empty } = state.selection;
  const { parent, parentOffset } = $from;
  const children = slice.content.content;
  if (!empty || !parent.isTextblock || parent.type.spec.code || $from.depth < 1 || children.length < 2) return null;
  const last = children.at(-1)!;
  // Whoever selects a whole line with the keyboard also gets the start of the next one.
  const isWhole = slice.openEnd > 0 && last.isTextblock && !last.content.size;
  const lines = isWhole ? children.slice(0, -1) : children;

  if (parentOffset > 0) {
    if (!isWhole) return null;
    const rest = parent.type.create('id' in parent.attrs ? { ...parent.attrs, id: null } : parent.attrs);
    return state.tr.replaceSelection(new Slice(Fragment.fromArray([...lines, rest]), slice.openStart, 1));
  }
  // In an empty line, the last piece takes its place, as always.
  if (!isWhole && !parent.content.size) return null;
  const joins = !isWhole && last.isTextblock && parent.type.contentMatch.matchFragment(last.content) !== null;
  const above = joins ? lines.slice(0, -1) : lines;
  const tr = state.tr;
  if (joins) tr.insert($from.pos, last.content);

  const container = $from.node(-1);
  const index = $from.index(-1);
  if (container.type === nodes.list_item && index === 0) {
    const list = $from.node(-2);
    const items = above.flatMap((node): readonly (Node | null)[] =>
      node.type === nodes.paragraph ? [nodes.list_item!.create(null, node)] : node.type === list.type ? node.children : [null]);
    if (items.includes(null)) return null;
    tr.insert($from.before(-1), items as Node[]);
  } else {
    if (!container.canReplace(index, index, Fragment.fromArray(above))) return null;
    tr.insert($from.before(), above);
  }
  const added = tr.doc.content.size - state.doc.content.size;
  return tr.setSelection(TextSelection.create(tr.doc, $from.pos + added));
}
