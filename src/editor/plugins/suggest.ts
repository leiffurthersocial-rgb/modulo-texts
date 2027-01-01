import { NodeSelection, Plugin, PluginKey, Selection, TextSelection, type Command, type EditorState } from 'prosemirror-state';

export interface Suggestion {
  trigger: '/' | '@';
  query: string;
  /** Where the trigger character is. */
  from: number;
  to: number;
}

interface SuggestState {
  active: Suggestion | null;
  /** Whether the "@" came from a menu. Then it goes again if nothing is chosen. */
  offered: boolean;
  /** Position of a trigger the person dismissed. */
  cancelled: number | null;
}

export const suggestKey = new PluginKey<SuggestState>('suggest');
/** "@" can be followed by a few words of a title, "/" by two. */
const TRIGGER = /(?:^|[\s(\ufffc])(?:(@)((?:[\p{L}\p{N}.\-]+ ?){0,5})|(\/)((?:[\p{L}\p{N}.\-]+ ?)?[\p{L}\p{N}.\-]*))$/u;

function find(state: EditorState): Suggestion | null {
  const { $from, empty } = state.selection;
  if (!empty || !(state.selection instanceof TextSelection) || $from.parent.type.spec.code || !$from.parent.isTextblock) return null;
  // Only the text directly before the cursor, so the positions are exact.
  const text = $from.nodeBefore?.isText ? $from.nodeBefore.text! : '';
  const match = TRIGGER.exec(text);
  if (!match) return null;
  const query = match[2] ?? match[4]!;
  const length = 1 + query.length;
  if (length === text.length && $from.pos - length > $from.start() && $from.parent.childBefore($from.parentOffset - length).node?.isText) return null;
  return { trigger: match[1] ? '@' : '/', query, from: $from.pos - length, to: $from.pos };
}

/** Notices "/" and "@" followed by a search text. The menus themselves are part of the interface. */
export const suggest = () =>
  new Plugin<SuggestState>({
    key: suggestKey,
    state: {
      init: () => ({ active: null, offered: false, cancelled: null }),
      apply(tr, value, _before, state) {
        if (tr.getMeta(suggestKey) === 'cancel') return { active: null, offered: false, cancelled: value.active && !tr.docChanged ? value.active.from : null };
        const cancelled = value.cancelled === null ? null : tr.mapping.map(value.cancelled, -1);
        const active = find(state);
        // Only typing opens a menu. Clicking into text that happens to contain "/" doesn't.
        if (!active || active.from === cancelled || (!value.active && !tr.docChanged)) return { active: null, offered: false, cancelled: active ? cancelled : null };
        return { active, offered: tr.getMeta(suggestKey) === 'offer' || value.offered, cancelled: null };
      },
    },
  });

export const cancelSuggestion: Command = (state, dispatch) => {
  const { active, offered } = suggestKey.getState(state) ?? {};
  if (!active) return false;
  const tr = state.tr;
  if (offered && !active.query) {
    // With the space that was put before it.
    const space = state.doc.textBetween(Math.max(active.from - 1, state.selection.$from.start()), active.from) === ' ';
    tr.delete(active.from - (space ? 1 : 0), active.to);
  }
  dispatch?.(tr.setMeta(suggestKey, 'cancel'));
  return true;
};

/** Opens the list of everything that can be referred to, as if "@" had been typed. */
export const offerReference: Command = (state, dispatch) => {
  const { $from } = state.selection;
  if (!$from.parent.inlineContent || $from.parent.type.spec.code) return false;
  const before = $from.parent.textBetween(0, $from.parentOffset, null, 'x').slice(-1);
  dispatch?.(state.tr.insertText(before && !/\s/.test(before) ? ' @' : '@').setMeta(suggestKey, 'offer'));
  return true;
};

/** Takes the selected reference or citation out and offers everything else in its place. */
export const suggestReferenceInstead: Command = (state, dispatch) => {
  const { selection } = state;
  if (!(selection instanceof NodeSelection) || !selection.node.isInline) return false;
  const without = state.tr.delete(selection.from, selection.to);
  // "@" is only noticed behind a space or a sign.
  const before = without.selection.$from.parent.textBetween(0, without.selection.$from.parentOffset, null, 'x').slice(-1);
  dispatch?.(without.insertText(before && !/[\s(]/.test(before) ? ' @' : '@').setMeta(suggestKey, 'offer'));
  return true;
};

/** Removes the typed "/…" or "@…" and runs a command in its place, as one change. */
export const replaceSuggestion = (command: Command): Command => (state, dispatch) => {
  const active = suggestKey.getState(state)?.active;
  if (!active) return command(state, dispatch);
  const removal = state.tr.delete(active.from, active.to);
  const without = state.apply(removal);
  return command(without, dispatch && ((tr) => {
    for (const step of tr.steps) removal.step(step);
    removal.setSelection(Selection.fromJSON(removal.doc, tr.selection.toJSON()));
    for (const key of Object.keys((tr as unknown as { meta: Record<string, unknown> }).meta)) removal.setMeta(key, tr.getMeta(key));
    dispatch(removal);
  }));
};
