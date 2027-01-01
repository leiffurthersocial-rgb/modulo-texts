import type { EditorView } from 'prosemirror-view';

/** The line with the cursor, if nothing is written on it yet. */
export function emptyLine(view: EditorView): HTMLElement | null {
  const { $from, empty } = view.state.selection;
  if (!empty || !$from.parent.isTextblock || $from.parent.childCount > 0) return null;
  const dom = view.nodeDOM($from.before());
  return dom instanceof HTMLElement ? dom : null;
}
