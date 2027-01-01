import { lift, setBlockType, wrapIn } from 'prosemirror-commands';
import { Fragment, type Node } from 'prosemirror-model';
import { liftListItem, wrapInList } from 'prosemirror-schema-list';
import { EditorState, Selection, TextSelection, type Command, type Transaction } from 'prosemirror-state';
import { FRONT_MATTER, schema } from '../schema/schema';

const { nodes } = schema;

export const STYLES = {
  body: 'Body',
  heading1: 'Heading 1',
  heading2: 'Heading 2',
  heading3: 'Heading 3',
  quote: 'Quote',
  code: 'Code block',
  title: 'Title',
  subtitle: 'Subtitle',
  authors: 'Authors',
  affiliation: 'Affiliation',
  abstract: 'Abstract',
} as const;
export type Style = keyof typeof STYLES;
export type ListType = 'bullet_list' | 'ordered_list';

const frontIndex = (name: string) => (FRONT_MATTER as readonly string[]).indexOf(name);
const isFront = (node: Node) => frontIndex(node.type.name) >= 0;
const isList = (node: Node) => node.type === nodes.bullet_list || node.type === nodes.ordered_list;

/** Runs commands one after another as a single change, so one undo takes all of them back. */
function sequence(...commands: Command[]): Command {
  return (state, dispatch) => {
    const tr = state.tr;
    let current = EditorState.create({ doc: state.doc, selection: state.selection });
    for (const command of commands) {
      let step: Transaction | undefined;
      if (!command(current, (result) => (step = result))) return false;
      if (!step) continue;
      for (const s of step.steps) tr.step(s);
      current = current.apply(step);
    }
    if (dispatch) dispatch(tr.setSelection(Selection.fromJSON(tr.doc, current.selection.toJSON())).scrollIntoView());
    return true;
  };
}

export function activeStyle(state: EditorState): Style | 'caption' | null {
  const { $from } = state.selection;
  for (let depth = $from.depth; depth > 0; depth--) {
    const { type, attrs } = $from.node(depth);
    if (type === nodes.heading) return `heading${attrs.level as 1 | 2 | 3}`;
    if (type === nodes.code_block) return 'code';
    if (type.name in STYLES) return type.name as Style;
    if (type === nodes.caption) return 'caption';
  }
  return $from.parent.type === nodes.paragraph ? 'body' : null;
}

export function activeList(state: EditorState): ListType | null {
  const { $from } = state.selection;
  for (let depth = $from.depth; depth > 0; depth--) {
    if (isList($from.node(depth))) return $from.node(depth).type.name as ListType;
  }
  return null;
}

/** Replaces the document's top-level elements, touching only the part that differs. */
function replaceChildren(tr: Transaction, children: Node[]): void {
  const old = tr.doc.children;
  let start = 0;
  while (start < old.length && start < children.length && old[start] === children[start]) start++;
  let end = 0;
  while (end < old.length - start && end < children.length - start && old.at(-1 - end) === children.at(-1 - end)) end++;
  const size = (list: readonly Node[]) => list.reduce((sum, node) => sum + node.nodeSize, 0);
  tr.replaceWith(size(old.slice(0, start)), tr.doc.content.size - size(end ? old.slice(-end) : []), children.slice(start, children.length - end));
}

/** Puts the cursor into `target`, at the same distance from the end of its text as before. */
function placeCursor(tr: Transaction, target: Node, fromEnd: number): void {
  tr.doc.descendants((node, pos) => {
    if (node === target) tr.setSelection(TextSelection.create(tr.doc, pos + 1 + Math.max(0, node.content.size - fromEnd)));
    return !node.isTextblock;
  });
}

const withBody = (children: Node[]) => (children.every(isFront) ? [...children, nodes.paragraph!.create()] : children);
const inlineOnly = (node: Node): Fragment =>
  node.type === nodes.code_block && node.childCount
    ? Fragment.from(node.textContent.split('\n').flatMap((line, i) => [
        ...(i ? [nodes.hard_break!.create()] : []),
        ...(line ? [schema.text(line)] : []),
      ]))
    : node.content;

/** Moves selected front matter into the body, below whatever front matter is left. */
const leaveFrontMatter: Command = (state, dispatch) => {
  const { $from, $to } = state.selection;
  if (!$from.depth || !isFront($from.node(1))) return true;
  const moved: Node[] = [];
  const kept: Node[] = [];
  state.doc.forEach((child, offset) => {
    const selected = (from: number, size: number) => from < $to.pos + ($to.pos === $from.pos ? 1 : 0) && from + size > $from.pos;
    if (!isFront(child) || !selected(offset, child.nodeSize)) return void kept.push(child);
    if (child.type !== nodes.abstract) return void moved.push(nodes.paragraph!.create(null, child.content));
    const rest: Node[] = [];
    child.forEach((para, inner) => (selected(offset + 1 + inner, para.nodeSize) ? moved : rest).push(para));
    if (rest.length) kept.push(child.copy(Fragment.from(rest)));
  });
  if (dispatch) {
    const at = kept.filter(isFront).length;
    const tr = state.tr;
    // A copy, so that the cursor can be put back even if the same paragraph object appears twice.
    const last = moved.pop()!;
    const target = last.copy(last.content);
    replaceChildren(tr, [...kept.slice(0, at), ...moved, target, ...kept.slice(at)]);
    placeCursor(tr, target, $to.parent.content.size - $to.parentOffset);
    dispatch(tr);
  }
  return true;
};

/** Lifts the selection out of lists and quotes, up to the top level of the document. */
const leaveContainers: Command = (state, dispatch) => {
  const steps: Command[] = [];
  let current = EditorState.create({ doc: state.doc, selection: state.selection });
  while (current.selection.$from.depth > 1 || current.selection.$to.depth > 1) {
    const { $from, $to } = current.selection;
    const inList = [$from, $to].some(($pos) => $pos.depth > 1 && $pos.node(-1).type === nodes.list_item);
    const out = inList ? liftListItem(nodes.list_item!) : lift;
    let next: EditorState | undefined;
    if (steps.length > 50 || !out(current, (tr) => (next = current.apply(tr))) || !next) return false;
    steps.push(out);
    current = next;
  }
  return sequence(...steps)(state, dispatch);
};

const setBlock = (name: 'paragraph' | 'heading' | 'code_block', level?: number): Command => (state, dispatch) => {
  setBlockType(nodes[name]!, level ? { level } : null)(state, dispatch);
  let fits = true;
  state.doc.nodesBetween(state.selection.from, state.selection.to, (node) => {
    if (node.isBlock && !node.isTextblock) fits = false;
  });
  return fits && state.selection instanceof TextSelection;
};

/** Code can only hold text: formulas become their source. Anything else that would be lost stops the change. */
const sourceForCode: Command = (state, dispatch) => {
  const tr = state.tr;
  let safe = true;
  for (const { $from, $to } of state.selection.ranges) {
    state.doc.nodesBetween($from.start(), $to.end(), (node, pos) => {
      if (['footnote', 'cross_ref', 'citation'].includes(node.type.name)) safe = false;
      if (node.type !== nodes.math_inline) return;
      const from = tr.mapping.map(pos);
      tr.replaceWith(from, from + 1, schema.text(`$${node.attrs.latex}$`));
    });
  }
  if (safe) dispatch?.(tr);
  return safe;
};

/** Turns the selected top-level text into front matter and moves it to its place at the top. */
const toFrontMatter = (name: (typeof FRONT_MATTER)[number]): Command => (state, dispatch) => {
  const { $from, $to } = state.selection;
  if (!$from.depth || !$to.depth) return false;
  const [first, last] = [$from.index(0), $to.index(0)];
  if (name !== 'abstract' && first !== last) return false;
  const all = state.doc.children;
  const selected = all.slice(first, last + 1);
  if (!selected.every((node) => node.isTextblock)) return false;
  const rest = [...all.slice(0, first), ...all.slice(last + 1)];
  const at = rest.findIndex((node) => node.type.name === name);
  const existing = at >= 0 ? rest.splice(at, 1)[0]! : null;
  const written = existing !== null && existing.textContent + existing.childCount !== '0' && !(name === 'abstract' && existing.textContent === '');
  if (written && name !== 'abstract') return false;

  const make = (type: string, node: Node) => nodes[type]!.create(null, inlineOnly(node));
  let target: Node;
  let created: Node;
  if (name === 'abstract') {
    const paragraphs = selected.map((node) => make('paragraph', node));
    target = paragraphs.at(-1)!;
    created = nodes.abstract!.create(null, [...(written ? existing.children : []), ...paragraphs]);
  } else {
    target = created = make(name, selected[0]!);
  }
  const slot = rest.filter((node) => isFront(node) && frontIndex(node.type.name) < frontIndex(name)).length;
  const children = withBody([...rest.slice(0, slot), created, ...rest.slice(slot)]);
  if (dispatch) {
    const tr = state.tr;
    replaceChildren(tr, children);
    placeCursor(tr, target, $to.parent.content.size - $to.parentOffset);
    dispatch(tr);
  }
  return true;
};

export function setStyle(style: Style): Command {
  const plain = [leaveFrontMatter, leaveContainers];
  const commands: Record<Style, Command[]> = {
    body: [...plain, setBlock('paragraph')],
    heading1: [...plain, setBlock('heading', 1)],
    heading2: [...plain, setBlock('heading', 2)],
    heading3: [...plain, setBlock('heading', 3)],
    quote: [...plain, setBlock('paragraph'), wrapIn(nodes.quote!)],
    code: [...plain, sourceForCode, setBlock('code_block')],
    title: [leaveContainers, toFrontMatter('title')],
    subtitle: [leaveContainers, toFrontMatter('subtitle')],
    authors: [leaveContainers, toFrontMatter('authors')],
    affiliation: [leaveContainers, toFrontMatter('affiliation')],
    abstract: [leaveContainers, toFrontMatter('abstract')],
  };
  // Without this, text already in an abstract would be lifted out of it and put back.
  return (state, dispatch) =>
    activeStyle(state) === style && state.selection.$from.sameParent(state.selection.$to)
      ? false
      : sequence(...commands[style])(state, dispatch);
}

export function toggleList(type: ListType): Command {
  return (state, dispatch) => {
    const { $from, $to } = state.selection;
    const range = $from.blockRange($to, isList) ?? $from.blockRange($to, (node) => node.type === nodes.list_item);
    for (let depth = range?.depth ?? 0; depth > 0; depth--) {
      const list = $from.node(depth);
      if (!isList(list)) continue;
      if (list.type.name === type) return liftListItem(nodes.list_item!)(state, dispatch);
      dispatch?.(state.tr.setNodeMarkup($from.before(depth), nodes[type]).scrollIntoView());
      return true;
    }
    if (!$from.depth || isFront($from.node(1))) return false;
    return sequence(...($from.parent.type === nodes.paragraph ? [] : [setBlock('paragraph')]), wrapInList(nodes[type]!))(state, dispatch);
  };
}

/** Return in the title, subtitle, authors or affiliation moves on instead of making a second one. */
export const enterInFrontMatter: Command = (state, dispatch) => {
  const { $from, $to } = state.selection;
  if ($from.depth !== 1 || !isFront($from.parent) || !$from.sameParent($to)) return false;
  if (!dispatch) return true;
  const tr = state.tr;
  const index = $from.index(0);
  const tail = $from.parent.content.cut($to.parentOffset);
  const next = state.doc.maybeChild(index + 1);
  if (tail.size === 0 && next && (isFront(next) || (next.type === nodes.paragraph && next.childCount === 0))) {
    tr.deleteSelection();
    tr.setSelection(Selection.near(tr.doc.resolve(tr.mapping.map($from.after()) + 1)));
  } else {
    const head = $from.parent.copy($from.parent.content.cut(0, $from.parentOffset));
    const paragraph = nodes.paragraph!.create(null, tail);
    const all = state.doc.children;
    const end = all.filter(isFront).length;
    replaceChildren(tr, [...all.slice(0, index), head, ...all.slice(index + 1, end), paragraph, ...all.slice(end)]);
    placeCursor(tr, paragraph, tail.size);
  }
  dispatch(tr.scrollIntoView());
  return true;
};
