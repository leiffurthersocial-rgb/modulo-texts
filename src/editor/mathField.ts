import { GapCursor } from 'prosemirror-gapcursor';
import { closeHistory } from 'prosemirror-history';
import { NodeSelection, Plugin, PluginKey, Selection, TextSelection, type Command, type EditorState } from 'prosemirror-state';
import type { Mark } from 'prosemirror-model';
import { schema } from '../schema/schema';

const { nodes } = schema;

interface MathFieldState {
  /** The formula being edited, or null. */
  pos: number | null;
  /** Its LaTeX before editing began. Null for a formula that was just inserted. */
  original: string | null;
}

export const mathFieldKey = new PluginKey<MathFieldState>('math-field');
const isMath = (type: unknown) => type === nodes.math_inline || type === nodes.math_block;

/** Remembers which formula is open for editing. The field itself is part of the interface. */
export const mathField = () =>
  new Plugin<MathFieldState>({
    key: mathFieldKey,
    state: {
      init: () => ({ pos: null, original: null }),
      apply(tr, value) {
        const next = (tr.getMeta(mathFieldKey) as MathFieldState | undefined) ?? value;
        if (next !== value || next.pos === null || !tr.docChanged) return next;
        const { pos, deletedAfter } = tr.mapping.mapResult(next.pos);
        if (deletedAfter || !isMath(tr.doc.nodeAt(pos)?.type)) return { pos: null, original: null };
        return { ...next, pos };
      },
    },
  });

export const openMath = (pos: number): Command => (state, dispatch) => {
  const node = state.doc.nodeAt(pos);
  if (!node || !isMath(node.type)) return false;
  dispatch?.(
    state.tr
      .setSelection(NodeSelection.create(state.doc, pos))
      .setMeta(mathFieldKey, { pos, original: String(node.attrs.latex) } satisfies MathFieldState),
  );
  return true;
};

/** An inserted formula or reference continues italic or bold text, so that typing after it does too. */
export const marksForNode = (state: EditorState): readonly Mark[] =>
  (state.storedMarks ?? state.selection.$from.marks()).filter((mark) => mark.type !== schema.marks.code);

export const insertMath = (kind: 'inline' | 'display'): Command => (state, dispatch) => {
  const { $from, $to, from, to } = state.selection;
  if (state.selection instanceof NodeSelection) return isMath(state.selection.node.type) && openMath(from)(state, dispatch);
  if (!$from.sameParent($to) || !$from.parent.isTextblock) return false;
  let latex = '';
  let lost = false;
  state.doc.nodesBetween(from, to, (node, pos) => {
    if (node.isText) latex += node.text!.slice(Math.max(0, from - pos), to - pos);
    else if (isMath(node.type)) latex += String(node.attrs.latex);
    else if (node.isInline && node.type !== nodes.hard_break) lost = true;
  });
  // A footnote or reference can't be part of a formula.
  if (lost) return false;
  latex = latex.trim();
  const tr = state.tr;
  let pos = from;
  if (kind === 'inline') {
    if (!$from.parent.canReplaceWith($from.index(), $to.indexAfter(), nodes.math_inline!)) return false;
    tr.replaceWith(from, to, nodes.math_inline!.create({ latex }, null, marksForNode(state)));
  } else {
    const container = $from.node(-1);
    const index = $from.index(-1);
    const block = nodes.math_block!.create({ latex });
    const before = $from.parent.content.cut(0, $from.parentOffset);
    const after = $from.parent.content.cut($to.parentOffset);
    const paragraph = nodes.paragraph!;
    if ($from.parent.type !== paragraph && !(nodes.heading === $from.parent.type && after.size === 0)) return false;
    const isLast = index === container.childCount - 1;
    const parts = [
      ...(before.size ? [$from.parent.copy(before)] : []),
      block,
      ...(after.size || isLast ? [paragraph.create(null, after)] : []),
    ];
    const replaced = container.content.cut(0, $from.before() - $from.start(-1)).append(parts.reduce((f, n) => f.addToEnd(n), container.content.cut(0, 0))).append(container.content.cut($from.after() - $from.start(-1)));
    if (!container.type.validContent(replaced)) return false;
    tr.replaceWith($from.before(), $from.after(), parts);
    pos = $from.before() + (before.size ? before.size + 2 : 0);
  }
  tr.setSelection(NodeSelection.create(tr.doc, pos)).setMeta(mathFieldKey, { pos, original: null } satisfies MathFieldState);
  dispatch?.(closeHistory(tr).scrollIntoView());
  return true;
};

/** Live changes go into the document at once, so they are saved, but not into the undo history. */
export const updateMath = (latex: string): Command => (state, dispatch) => {
  const { pos } = mathFieldKey.getState(state)!;
  if (pos === null) return false;
  const tr = state.tr.setNodeAttribute(pos, 'latex', latex).setMeta('addToHistory', false);
  dispatch?.(tr.setSelection(NodeSelection.create(tr.doc, pos)));
  return true;
};

/**
 * Ends editing. The whole edit becomes a single undo step. "next" is Return: the cursor goes to a line of text
 * below an equation, and there will be one. Otherwise nothing is added to the document.
 */
export const closeMath = (side: 'before' | 'after' | 'next'): Command => (state, dispatch) => {
  const { pos, original } = mathFieldKey.getState(state)!;
  const node = pos === null ? null : state.doc.nodeAt(pos);
  if (pos === null || !node) return false;
  if (!dispatch) return true;
  const latex = String(node.attrs.latex);
  const closed: MathFieldState = { pos: null, original: null };

  // Put the old source back without a trace, then apply the new one as the change to remember.
  let current = state;
  const step = (tr: typeof state.tr) => {
    dispatch(tr);
    current = current.apply(tr);
  };
  if (latex !== (original ?? '')) step(current.tr.setNodeAttribute(pos, 'latex', original ?? '').setMeta('addToHistory', false));

  const tr = current.tr;
  if (latex.trim() === '') tr.delete(pos, pos + node.nodeSize);
  else if (latex !== (original ?? '')) tr.setNodeAttribute(pos, 'latex', latex);
  const end = latex.trim() === '' ? pos : pos + node.nodeSize;
  const target = side === 'before' ? pos : end;
  if (node.isInline) tr.setSelection(TextSelection.create(tr.doc, target));
  else {
    const following = tr.doc.resolve(end).nodeAfter;
    // What was typed after a new equation is not meant for the next heading, nor for a paragraph of its own.
    const goesOn = following && following.type === nodes.paragraph && /^(?:$|[\s\p{Ll}\p{P}\ufffc])/u.test(following.textBetween(0, following.content.size, null, '\ufffc'));
    if (!following || (side === 'next' && !(original === null ? goesOn : following.isTextblock))) tr.insert(end, nodes.paragraph!.create());
    const $target = tr.doc.resolve(target);
    const beside = side === 'before' ? $target.nodeBefore : $target.nodeAfter;
    // Between two equations there is no text to put the cursor in, and selecting the other one would edit it.
    tr.setSelection(beside?.type === nodes.math_block ? new GapCursor($target) : Selection.near($target, side === 'before' ? -1 : 1));
  }
  tr.setMeta(mathFieldKey, closed).scrollIntoView();
  // A new formula joins the step that inserted it, which is how the history plugin marks follow-up changes.
  step(original === null ? tr.setMeta('appendedTransaction', tr) : closeHistory(tr));
  return true;
};
