import { Plugin, PluginKey, Selection, TextSelection, type Command, type EditorState } from 'prosemirror-state';

export interface Suggestion {
  trigger: '/' | '@';
  query: string;
  /** Where the trigger character is. */
  from: number;
  to: number;
}

interface SuggestState {
  active: Suggestion | null;
  /** Position of a trigger the person dismissed. */
  cancelled: number | null;
}

export const suggestKey = new PluginKey<SuggestState>('suggest');
const TRIGGER = /(?:^|[\s(\ufffc])([/@])((?:[\p{L}\p{N}.\-]+ ?)?[\p{L}\p{N}.\-]*)$/u;

function find(state: EditorState): Suggestion | null {
  const { $from, empty } = state.selection;
  if (!empty || !(state.selection instanceof TextSelection) || $from.parent.type.spec.code || !$from.parent.isTextblock) return null;
  // Only the text directly before the cursor, so the positions are exact.
  const text = $from.nodeBefore?.isText ? $from.nodeBefore.text! : '';
  const match = TRIGGER.exec(text);
  if (!match) return null;
  const length = 1 + match[2]!.length;
  if (length === text.length && $from.pos - length > $from.start() && $from.parent.childBefore($from.parentOffset - length).node?.isText) return null;
  return { trigger: match[1] as '/' | '@', query: match[2]!, from: $from.pos - length, to: $from.pos };
}

/** Notices "/" and "@" followed by a search text. The menus themselves are part of the interface. */
export const suggest = () =>
  new Plugin<SuggestState>({
    key: suggestKey,
    state: {
      init: () => ({ active: null, cancelled: null }),
      apply(tr, value, _before, state) {
        if (tr.getMeta(suggestKey) === 'cancel') return { active: null, cancelled: value.active?.from ?? null };
        const cancelled = value.cancelled === null ? null : tr.mapping.map(value.cancelled, -1);
        const active = find(state);
        // Only typing opens a menu. Clicking into text that happens to contain "/" doesn't.
        if (!active || active.from === cancelled || (!value.active && !tr.docChanged)) return { active: null, cancelled: active ? cancelled : null };
        return { active, cancelled: null };
      },
    },
  });

export const cancelSuggestion: Command = (state, dispatch) => {
  if (!suggestKey.getState(state)?.active) return false;
  dispatch?.(state.tr.setMeta(suggestKey, 'cancel'));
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
