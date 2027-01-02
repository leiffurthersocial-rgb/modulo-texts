import { lift, wrapIn } from 'prosemirror-commands';
import { closeHistory } from 'prosemirror-history';
import { Fragment, type Node, type ResolvedPos } from 'prosemirror-model';
import { liftListItem, wrapInList } from 'prosemirror-schema-list';
import { AllSelection, EditorState, NodeSelection, Selection, TextSelection, type Command, type Transaction } from 'prosemirror-state';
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
    if (dispatch) dispatch(closeHistory(tr.setSelection(Selection.fromJSON(tr.doc, current.selection.toJSON())).scrollIntoView()));
    return true;
  };
}

function styleAt($pos: ResolvedPos): Style | 'caption' | null {
  for (let depth = $pos.depth; depth > 0; depth--) {
    const { type, attrs } = $pos.node(depth);
    if (type === nodes.heading) return `heading${attrs.level as 1 | 2 | 3}`;
    if (type === nodes.code_block) return 'code';
    if (type.name in STYLES) return type.name as Style;
    if (type === nodes.caption) return 'caption';
  }
  return $pos.parent.type === nodes.paragraph ? 'body' : null;
}

export const activeStyle = (state: EditorState) => styleAt(state.selection.$from);

/** Whether everything selected already has a style. */
function isAll(state: EditorState, style: Style): boolean {
  const { from, to } = state.selection;
  let found = false;
  let all = true;
  state.doc.nodesBetween(from, to, (node, pos) => {
    if (!node.isTextblock) return;
    found = true;
    if (styleAt(state.doc.resolve(pos + 1)) !== style) all = false;
  });
  return found && all;
}

export function activeList(state: EditorState): ListType | null {
  const { $from } = state.selection;
  for (let depth = $from.depth; depth > 0; depth--) {
    if (isList($from.node(depth))) return $from.node(depth).type.name as ListType;
  }
  return null;
}

const sizeOf = (list: readonly Node[]) => list.reduce((sum, node) => sum + node.nodeSize, 0);

/** Replaces the document's top-level elements, touching only the part that differs. */
function replaceChildren(tr: Transaction, children: Node[]): void {
  const old = tr.doc.children;
  let start = 0;
  while (start < old.length && start < children.length && old[start] === children[start]) start++;
  let end = 0;
  while (end < old.length - start && end < children.length - start && old.at(-1 - end) === children.at(-1 - end)) end++;
  tr.replaceWith(sizeOf(old.slice(0, start)), tr.doc.content.size - sizeOf(end ? old.slice(-end) : []), children.slice(start, children.length - end));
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

/** "Select all", or a block selected as a whole, becomes a selection of the text in it. */
const selectText: Command = (state, dispatch) => {
  const { doc, selection, tr } = state;
  const whole = selection instanceof NodeSelection && selection.node.isBlock && !selection.node.isAtom && !selection.node.type.spec.isolating;
  if (selection instanceof AllSelection || whole) {
    dispatch?.(tr.setSelection(TextSelection.between(doc.resolve(selection.from + (whole ? 1 : 0)), doc.resolve(selection.to - (whole ? 1 : 0)))));
  }
  return true;
};

/** Moves selected front matter into the body, below whatever front matter is left. */
const leaveFrontMatter: Command = (state, dispatch) => {
  const { $from, $to } = state.selection;
  if (!$from.depth || !isFront($from.node(1))) return true;
  const moved: Node[] = [];
  const kept: Node[] = [];
  /** What stood below the moved lines in the abstract. It ends where they were. */
  const below: Node[] = [];
  state.doc.forEach((child, offset) => {
    const selected = (from: number, size: number) => from < $to.pos + ($to.pos === $from.pos ? 1 : 0) && from + size > $from.pos;
    if (!isFront(child) || !selected(offset, child.nodeSize)) return void kept.push(child);
    if (child.type !== nodes.abstract) return void moved.push(nodes.paragraph!.create(null, child.content));
    const rest: Node[] = [];
    child.forEach((para, inner) => {
      const isMoved = selected(offset + 1 + inner, para.nodeSize);
      (isMoved ? moved : rest.length && moved.length ? below : rest).push(para);
    });
    if (rest.length) kept.push(child.copy(Fragment.from(rest)));
  });
  if (dispatch) {
    const at = kept.filter(isFront).length;
    const tr = state.tr;
    const { selection, doc } = state;
    // Everything after the front matter stays where it is, counted from the end of the document.
    const wasBehind = $to.depth > 0 && !isFront($to.node(1)) ? doc.content.size - $to.pos : null;
    // Copies, so that the moved lines can be found again even if the same paragraph object appears twice.
    const targets = moved.map((node) => node.copy(node.content));
    replaceChildren(tr, [...kept.slice(0, at), ...targets, ...below, ...kept.slice(at)]);
    let start = 0;
    let end = 0;
    tr.doc.forEach((node, offset) => {
      if (node === targets[0]) start = offset + 1;
      if (node === targets.at(-1)) end = offset + 1;
    });
    const inFirst = $from.parent.isTextblock ? Math.min($from.parentOffset, targets[0]!.content.size) : 0;
    const inLast = $to.parent.isTextblock ? Math.min($to.parentOffset, targets.at(-1)!.content.size) : targets.at(-1)!.content.size;
    const head = wasBehind === null ? end + inLast : tr.doc.content.size - wasBehind;
    const anchor = selection.empty ? head : start + inFirst;
    tr.setSelection(TextSelection.between(tr.doc.resolve(anchor), tr.doc.resolve(head)));
    dispatch(tr);
  }
  return true;
};

const inTable = ($pos: ResolvedPos) => $pos.depth > 0 && ($pos.node(1).type === nodes.table_figure || $pos.node(1).type === nodes.figure);

/** Lifts everything selected out of lists and quotes, up to the top level of the document. */
const leaveContainers: Command = (state, dispatch) => {
  const tr = state.tr;
  for (let round = 0; round < 2000; round++) {
    const from = tr.mapping.map(state.selection.from, 1);
    const to = Math.max(from, tr.mapping.map(state.selection.to, -1));
    let inside = -1;
    tr.doc.nodesBetween(from, to, (node, pos) => {
      if (inside >= 0 || !node.isTextblock) return inside < 0;
      const $in = tr.doc.resolve(pos + 1);
      if ($in.depth > 1 && !inTable($in) && !isFront($in.node(1))) inside = pos + 1;
      return false;
    });
    if (inside < 0) {
      const { $from, $to } = state.selection;
      if (inTable($from) && $from.sameParent($to)) return false;
      dispatch?.(tr.setSelection(TextSelection.between(tr.doc.resolve(from), tr.doc.resolve(to))));
      return true;
    }
    const current = EditorState.create({ doc: tr.doc, selection: TextSelection.create(tr.doc, inside) });
    const out = current.selection.$from.node(-1).type === nodes.list_item ? liftListItem(nodes.list_item!) : lift;
    let step: Transaction | undefined;
    if (!out(current, (result) => (step = result)) || !step) return false;
    for (const s of step.steps) tr.step(s);
  }
  return false;
};

/** The lines of a code box that are selected, as the first and the one after the last. */
function selectedLines(lines: string[], from: number, to: number): [number, number] {
  const touched: number[] = [];
  let at = 0;
  lines.forEach((line, i) => {
    const end = at + line.length;
    // A line counts once something in it is selected, not where a selection only ends at its edge.
    if (from === to ? at <= from && from <= end : (at < to || i === 0) && (end > from || i === lines.length - 1)) touched.push(i);
    at = end + 1;
  });
  // Only a line break is selected.
  if (!touched.length) touched.push(lines.join('\n').slice(0, from).split('\n').length - 1);
  return [touched[0]!, touched.at(-1)! + 1];
}

const isBlank = (line: string) => !line.trim();

/** The paragraphs of the page itself that are selected, or the one with the cursor. */
function selectedParagraphs({ doc, selection: { from, to } }: EditorState): { node: Node; pos: number }[] {
  const found: { node: Node; pos: number }[] = [];
  doc.forEach((node, pos) => void (node.type === nodes.paragraph && pos < to && pos + node.nodeSize > from && found.push({ node, pos })));
  return found;
}
const setIndent = (change: (now: boolean | null) => boolean | null): Command => (state, dispatch) => {
  const changed = selectedParagraphs(state).map(({ node, pos }) => ({ pos, was: node.attrs.indent as boolean | null, indent: change(node.attrs.indent as boolean | null) })).filter(({ was, indent }) => was !== indent);
  if (!changed.length) return false;
  const tr = state.tr;
  for (const { pos, indent } of changed) tr.setNodeAttribute(pos, 'indent', indent);
  dispatch?.(tr.scrollIntoView());
  return true;
};
const atStart = ({ selection: { empty, $from } }: EditorState) => empty && $from.parentOffset === 0;
/** Tab at the start of a paragraph, as in Word. */
export const indentFirstLine: Command = (state, dispatch) => (atStart(state) || !state.selection.empty) && setIndent(() => true)(state, dispatch);
/** Shift+Tab takes an indent away, be it typed or from the settings. */
export const outdentFirstLine: Command = setIndent((now) => (now ? null : false));
/** Backspace first takes the indent away, and only then joins the paragraph to the one before. */
export const backspaceOverIndent: Command = (state, dispatch) => atStart(state) && state.selection.$from.parent.attrs.indent === true && setIndent(() => null)(state, dispatch);
export const isIndented = (state: EditorState): boolean => selectedParagraphs(state).some(({ node }) => node.attrs.indent === true);
export const toggleIndent: Command = (state, dispatch) => setIndent(() => (isIndented(state) ? null : true))(state, dispatch);

/** Takes the selected lines out of their code boxes, as paragraphs. What isn't selected stays code. */
const takeLinesOut: Command = (state, dispatch) => {
  const { tr, selection } = state;
  let { anchor, head } = selection;
  const boxes: [Node, number][] = [];
  state.doc.nodesBetween(selection.from, selection.to, (node, pos) => void (node.type === nodes.code_block && boxes.push([node, pos])));
  // From the last to the first, so that the places of the others stay right.
  for (const [box, pos] of boxes.reverse()) {
    const lines = box.textContent.split('\n');
    const start = pos + 1;
    const inside = (place: number) => place >= start && place <= start + box.content.size;
    const [first, end] = selectedLines(lines, Math.max(selection.from - start, 0), Math.min(selection.to - start, box.content.size));
    const code = (part: string[]) => (part.length ? [box.copy(Fragment.from(schema.text(part.join('\n'))))] : []);
    // Empty lines next to the cut go.
    const before = code(lines.slice(0, lines.slice(0, first).findLastIndex((line) => !isBlank(line)) + 1));
    const next = lines.slice(end).findIndex((line) => !isBlank(line));
    const after = code(next < 0 ? [] : lines.slice(end + next));
    const written = lines.flatMap((line, i) => (i < first || i >= end || isBlank(line) ? [] : [i]));
    const kept = written.length ? written : [first];
    const paragraphs = kept.map((i) => nodes.paragraph!.create(null, lines[i] ? schema.text(lines[i]) : null));
    const place = (old: number) => {
      const offsetIn = old - start;
      let line = 0;
      let lineStart = 0;
      while (line < lines.length - 1 && offsetIn > lineStart + lines[line]!.length) lineStart += lines[line++]!.length + 1;
      const following = kept.findIndex((i) => i >= line);
      const index = following < 0 ? kept.length - 1 : following;
      const offset = kept[index] === line ? offsetIn - lineStart : following < 0 ? paragraphs[index]!.content.size : 0;
      return pos + sizeOf([...before, ...paragraphs.slice(0, index)]) + 1 + offset;
    };
    const all = [...before, ...paragraphs, ...after];
    const grown = sizeOf(all) - box.nodeSize;
    tr.replaceWith(pos, pos + box.nodeSize, all);
    const moved = (old: number) => (inside(old) ? place(old) : old > pos ? old + grown : old);
    [anchor, head] = [moved(anchor), moved(head)];
  }
  if (boxes.length) tr.setSelection(TextSelection.between(tr.doc.resolve(anchor), tr.doc.resolve(head)));
  dispatch?.(tr);
  return true;
};

/** Code boxes that were selected together become a single one. */
const joinCode: Command = (state, dispatch) => {
  const { tr } = state;
  const { from, to } = state.selection;
  const edges: number[] = [];
  let language = '';
  let start = 0;
  state.doc.forEach((node, offset, index) => {
    if (node.type !== nodes.code_block) return;
    const before = index ? state.doc.child(index - 1) : null;
    const own = String(node.attrs.language);
    // A box that the selection only touches is a neighbour: the line between two boxes came out of them.
    const near = before?.type === nodes.code_block && offset + node.nodeSize > from && offset - before.nodeSize < to;
    if (near && (!own || !language || own === language)) {
      edges.push(offset);
      if (own && !language) tr.setNodeAttribute(start, 'language', own);
      language ||= own;
    } else [language, start] = [own, offset];
  });
  for (const edge of edges.reverse()) tr.insertText('\n', edge - 1).join(edge + 1);
  // At the end of a line, the cursor stays there and doesn't go to the next one.
  if (edges.length && state.selection instanceof TextSelection) tr.setSelection(TextSelection.create(tr.doc, tr.mapping.map(state.selection.anchor, -1), tr.mapping.map(state.selection.head, -1)));
  dispatch?.(tr);
  return true;
};

/** Changes every selected line of text. Equations, figures and tables in between stay as they are. */
const setBlock = (name: 'paragraph' | 'heading' | 'code_block', level?: number): Command => (state, dispatch) => {
  const type = nodes[name]!;
  const { from, to } = state.selection;
  let any = false;
  state.doc.nodesBetween(from, to, (node, pos) => {
    if (node.isTextblock && !inTable(state.doc.resolve(pos + 1))) any = true;
    return !node.isTextblock;
  });
  if (!any) return false;
  const tr = state.tr;
  // Keeps the heading's id, so that references to it still work, and the language of code.
  tr.setBlockType(from, to, type, (node) => ({ ...(node.type === type ? node.attrs : {}), ...(level ? { level } : {}) }));
  dispatch?.(tr);
  return true;
};

/** Code can only hold text: formulas become their source. Anything else that would be lost stops the change. */
const sourceForCode: Command = (state, dispatch) => {
  const tr = state.tr;
  let safe = true;
  state.doc.nodesBetween(state.selection.from, state.selection.to, (line, start) => {
    if (!line.isTextblock) return !inTable(state.doc.resolve(start + 1));
    line.forEach((node, offset) => {
      if (['footnote', 'cross_ref', 'citation'].includes(node.type.name)) safe = false;
      if (node.type !== nodes.math_inline) return;
      const from = tr.mapping.map(start + 1 + offset);
      tr.replaceWith(from, from + 1, schema.text('$' + String(node.attrs.latex) + '$'));
    });
    return false;
  });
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
  const isEmpty = (node: Node) => node.content.size === 0 || (node.type === nodes.abstract && node.childCount === 1 && node.firstChild!.content.size === 0);
  const written = existing !== null && !isEmpty(existing);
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
  const plain = [takeLinesOut, leaveFrontMatter, leaveContainers];
  const commands: Record<Style, Command[]> = {
    body: [...plain, setBlock('paragraph')],
    heading1: [...plain, setBlock('heading', 1)],
    heading2: [...plain, setBlock('heading', 2)],
    heading3: [...plain, setBlock('heading', 3)],
    quote: [...plain, setBlock('paragraph'), wrapIn(nodes.quote!)],
    code: [leaveFrontMatter, leaveContainers, sourceForCode, setBlock('code_block'), joinCode],
    title: [takeLinesOut, leaveContainers, toFrontMatter('title')],
    subtitle: [takeLinesOut, leaveContainers, toFrontMatter('subtitle')],
    authors: [takeLinesOut, leaveContainers, toFrontMatter('authors')],
    affiliation: [takeLinesOut, leaveContainers, toFrontMatter('affiliation')],
    abstract: [takeLinesOut, leaveContainers, toFrontMatter('abstract')],
  };
  return (state, dispatch) => {
    if (state.doc.type !== nodes.doc || isAll(state, style)) return false;
    const { $from, $to } = state.selection;
    // Code in a list item becomes text of the same item.
    const inList = style === 'body' && $from.parent.type === nodes.code_block && $from.sameParent($to) && $from.depth > 1;
    return sequence(selectText, ...(inList ? [takeLinesOut] : commands[style]))(state, dispatch);
  };
}

/** Some library commands say they apply and then do nothing. This finds out by trying. */
const honest = (command: Command): Command => (state, dispatch) => {
  let result: Transaction | undefined;
  if (!command(state, (tr) => (result = tr)) || !result) return false;
  dispatch?.(result);
  return true;
};

export function toggleList(type: ListType): Command {
  return (state, dispatch) => {
    if (state.doc.type !== nodes.doc) return false;
    const { $from, $to } = state.selection;
    const range = $from.blockRange($to, isList) ?? $from.blockRange($to, (node) => node.type === nodes.list_item);
    for (let depth = range?.depth ?? 0; depth > 0; depth--) {
      const list = $from.node(depth);
      if (!isList(list)) continue;
      if (list.type.name === type) return honest(sequence(liftListItem(nodes.list_item!)))(state, dispatch);
      dispatch?.(closeHistory(state.tr.setNodeMarkup($from.before(depth), nodes[type]).scrollIntoView()));
      return true;
    }
    if ($from.depth && isFront($from.node(1))) return false;
    return sequence(selectText, takeLinesOut, leaveContainers, setBlock('paragraph'), wrapInList(nodes[type]!))(state, dispatch);
  };
}

/** Return in the title, subtitle, authors or affiliation moves on instead of making a second one. */
export const enterInFrontMatter: Command = (state, dispatch) => {
  const { $to } = state.selection;
  // A selected formula or reference is not text to overwrite. The line splits after it.
  const $from = state.selection instanceof NodeSelection ? $to : state.selection.$from;
  if ($from.depth !== 1 || !isFront($from.parent) || !$from.parent.isTextblock || !$from.sameParent($to)) return false;
  if (!dispatch) return true;
  const tr = state.tr;
  const index = $from.index(0);
  const tail = $from.parent.content.cut($to.parentOffset);
  const next = state.doc.maybeChild(index + 1);
  if (tail.size === 0 && next && (isFront(next) || (next.type === nodes.paragraph && next.childCount === 0))) {
    tr.delete($from.pos, $to.pos);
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

const isCode = ($pos: ResolvedPos) => $pos.parent.type === nodes.code_block;

/** Goes on below a code box: on the empty line that is there, or on a new one. */
export const leaveCode: Command = (state, dispatch) => {
  const { $from, $to } = state.selection;
  if (!isCode($from) || !$from.sameParent($to)) return false;
  if (!dispatch) return true;
  const { tr } = state;
  const after = $from.after();
  const next = tr.doc.resolve(after).nodeAfter;
  if (!next || next.type !== nodes.paragraph || next.childCount) tr.insert(after, nodes.paragraph!.create());
  dispatch(closeHistory(tr.setSelection(TextSelection.create(tr.doc, after + 1)).scrollIntoView()));
  return true;
};

/** Return on a second empty line at the end of a box. A single empty line is common in code. */
export const enterLeavesCode: Command = (state, dispatch) => {
  const { $from, empty } = state.selection;
  const blank = /(?:^|\n)[ \t]*\n[ \t]*$/.exec($from.parent.textContent)?.[0];
  if (!empty || !isCode($from) || $from.parentOffset < $from.parent.content.size || !blank) return false;
  if (!dispatch) return true;
  const shorter = state.apply(state.tr.delete($from.pos - blank.length, $from.pos));
  const tr = state.tr.delete($from.pos - blank.length, $from.pos);
  leaveCode(shorter, (step) => {
    for (const s of step.steps) tr.step(s);
    dispatch(closeHistory(tr.setSelection(Selection.fromJSON(tr.doc, step.selection.toJSON())).scrollIntoView()));
  });
  return true;
};

/** Arrow down at the very end of the document, where there is no line to go to yet. */
export const downLeavesCode: Command = (state, dispatch) => {
  const { $from, empty } = state.selection;
  if (!empty || !isCode($from) || $from.depth !== 1 || $from.index(0) < state.doc.childCount - 1) return false;
  return $from.parent.textBetween($from.parentOffset, $from.parent.content.size).includes('\n') ? false : leaveCode(state, dispatch);
};

export const backspaceInEmptyCode: Command = (state, dispatch) => {
  const { $from, empty } = state.selection;
  if (!empty || !isCode($from) || $from.parent.childCount) return false;
  dispatch?.(state.tr.setBlockType($from.pos, $from.pos, nodes.paragraph!).scrollIntoView());
  return true;
};
const hasObjects = (node: Node) => node.children.some((child) => !child.isText);

/**
 * Joining a line to a code block would throw away its formulas, footnotes and references. So a deletion that
 * starts or ends next to code removes what is selected and leaves such a line where it is.
 */
export const protectFromCode = (direction: 'back' | 'forward'): Command => (state, dispatch) => {
  const { $from, $to, empty } = state.selection;
  if (!(state.selection instanceof TextSelection)) return false;
  if (!empty) {
    if (!isCode($from) || $from.sameParent($to) || !hasObjects($to.parent)) return false;
    const tr = state.tr.delete($to.start(), $to.pos);
    const before = $to.before();
    if (before > $from.after()) tr.delete($from.after(), before);
    tr.delete($from.pos, $from.end());
    dispatch?.(tr.setSelection(TextSelection.create(tr.doc, $from.pos)).scrollIntoView());
    return true;
  }
  const back = direction === 'back';
  if (back ? $from.parentOffset > 0 || isCode($from) : $from.parentOffset < $from.parent.content.size || !isCode($from)) return false;
  const edge = state.doc.resolve(back ? $from.before() : $from.after());
  const neighbour = back ? edge.nodeBefore : edge.nodeAfter;
  const line = back ? $from.parent : neighbour;
  if (!neighbour || !line || (back && neighbour.type !== nodes.code_block) || !hasObjects(line)) return false;
  dispatch?.(state.tr.setSelection(Selection.near(edge, back ? -1 : 1)).scrollIntoView());
  return true;
};

/** Return over a selection. Deleting it can leave an equation selected, which the library's own command can't split. */
export const enterOverSelection: Command = (state, dispatch) => {
  if (!(state.selection instanceof TextSelection) || state.selection.empty) return false;
  const tr = state.tr.deleteSelection();
  if (tr.selection.$from.parent.isTextblock) return false;
  dispatch?.(tr.scrollIntoView());
  return true;
};

/** The end of what is written. A list of sources or a table of contents at the end is not text to write in. */
export const endOfText: Command = (state, dispatch) => {
  const { doc, tr } = state;
  const last = Selection.findFrom(doc.resolve(doc.content.size), -1, true);
  if (!last) return false;
  dispatch?.(tr.setSelection(TextSelection.create(doc, last.to)).scrollIntoView());
  return true;
};

/** Arrow up or down into an empty line, such as an abstract that isn't written yet. Browsers jump over those. */
export const intoEmptyLine = (direction: -1 | 1): Command => (state, dispatch, view) => {
  const { $from, empty } = state.selection;
  if (!empty || !view || !$from.parent.isTextblock || inTable($from) || !view.endOfTextblock(direction < 0 ? 'up' : 'down')) return false;
  const next = Selection.findFrom(state.doc.resolve(direction < 0 ? $from.before() : $from.after()), direction);
  if (!(next instanceof TextSelection) || next.$from.parent.childCount || inTable(next.$from)) return false;
  dispatch?.(state.tr.setSelection(next).scrollIntoView());
  return true;
};
