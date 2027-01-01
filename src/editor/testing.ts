import type { Node } from 'prosemirror-model';
import { EditorState, TextSelection, type Command, type Plugin } from 'prosemirror-state';
import type { EditorView } from 'prosemirror-view';

/** Puts the cursor after the first occurrence of `text`, or selects it. For tests. */
export function stateAt(doc: Node, text: string, plugins: Plugin[] = [], select = false): EditorState {
  let found = -1;
  doc.descendants((node, pos) => {
    if (found < 0 && node.isText && node.text!.includes(text)) found = pos + node.text!.indexOf(text);
  });
  if (found < 0) throw new Error(`"${text}" is not in the document`);
  const end = found + text.length;
  return EditorState.create({ doc, plugins, selection: TextSelection.create(doc, select ? found : end, end) });
}

export function run(state: EditorState, command: Command): EditorState {
  let next = state;
  if (!command(state, (tr) => (next = state.apply(tr)))) throw new Error('The command does not apply here');
  next.doc.check();
  return next;
}

/** Types one character at a time, the way a browser reports it. */
export function type(state: EditorState, text: string): EditorState {
  const view = {
    state,
    composing: false,
    dispatch(tr: EditorState['tr']) {
      view.state = view.state.apply(tr);
    },
  };
  for (const char of text) {
    const { from, to } = view.state.selection;
    const handled = view.state.plugins.some((plugin) =>
      plugin.props.handleTextInput?.call(plugin, view as unknown as EditorView, from, to, char, () => view.state.tr.insertText(char, from, to)),
    );
    if (!handled) view.dispatch(view.state.tr.insertText(char, from, to));
  }
  view.state.doc.check();
  return view.state;
}
