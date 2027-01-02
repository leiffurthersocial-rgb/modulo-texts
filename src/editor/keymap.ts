import { baseKeymap, chainCommands, exitCode, toggleMark } from 'prosemirror-commands';
import { closeHistory, redo, undo } from 'prosemirror-history';
import { undoInputRule } from 'prosemirror-inputrules';
import { liftListItem, sinkListItem, splitListItem } from 'prosemirror-schema-list';
import { NodeSelection, type Command, type EditorState } from 'prosemirror-state';
import { addRowAfter, goToNextCell, isInTable } from 'prosemirror-tables';
import type { EditorView } from 'prosemirror-view';
import { schema } from '../schema/schema';
import { backspaceInEmptyCode, backspaceOverIndent, downLeavesCode, endOfText, enterInFrontMatter, enterLeavesCode, enterOverSelection, indentFirstLine, intoEmptyLine, leaveCode, outdentFirstLine, protectFromCode, setStyle, toggleList } from './commands';
import { addLine, exitCaption, insertFootnote, safeBackspace } from './insert';
import { insertMath, openMath } from './mathField';

const { nodes, marks } = schema;

/** "```python" and Return start a code block, as in Markdown. */
const enterCodeFence: Command = (state, dispatch) => {
  const { $from, empty } = state.selection;
  const match = /^```([\w+#-]*)$/.exec($from.parent.textContent);
  if (!empty || !match || $from.parent.type !== nodes.paragraph || $from.parent.content.size !== match[0].length || $from.parentOffset !== match[0].length) return false;
  if (!$from.node(-1).canReplaceWith($from.index(-1), $from.indexAfter(-1), nodes.code_block!)) return false;
  dispatch?.(state.tr.delete($from.start(), $from.end()).setBlockType($from.start(), $from.start(), nodes.code_block!, { language: match[1] }));
  return true;
};

const editSelectedMath: Command = (state, dispatch) =>
  state.selection instanceof NodeSelection && openMath(state.selection.from)(state, dispatch);

/** Tab in the last cell adds a row, as people expect from Word. */
const tabInTable: Command = (state, dispatch, view) => {
  if (!isInTable(state)) return false;
  if (goToNextCell(1)(state, dispatch)) return true;
  if (!dispatch || !view) return true;
  addRowAfter(state, dispatch);
  return goToNextCell(1)(view.state, view.dispatch);
};

const INDENT = '    ';
/** Where the selected lines of a code box start, or null outside of one. */
function codeLines({ selection: { $from, $to } }: EditorState): { at: number; text: string }[] | null {
  if ($from.parent.type !== nodes.code_block || $from.parent !== $to.parent) return null;
  const text = $from.parent.textContent;
  const starts = [text.lastIndexOf('\n', $from.parentOffset - 1) + 1];
  for (let at = text.indexOf('\n', starts[0]); at >= 0 && at + 1 < $to.parentOffset; at = text.indexOf('\n', at + 1)) starts.push(at + 1);
  return starts.map((start) => ({ at: $from.start() + start, text: text.slice(start) }));
}

const indentCode: Command = (state, dispatch) => {
  const lines = codeLines(state);
  if (!lines) return false;
  const tr = state.tr;
  if (state.selection.empty) tr.insertText(INDENT);
  else for (const { at } of lines.reverse()) tr.insertText(INDENT, at);
  dispatch?.(tr.scrollIntoView());
  return true;
};

const outdentCode: Command = (state, dispatch) => {
  const lines = codeLines(state);
  if (!lines) return false;
  const tr = state.tr;
  for (const { at, text } of lines.reverse()) {
    const size = /^(?:\t| {1,4})?/.exec(text)![0].length;
    if (size) tr.delete(at, at + size);
  }
  dispatch?.(tr.scrollIntoView());
  return true;
};

const lineBreak: Command = chainCommands(exitCode, (state, dispatch) => {
  const { $from } = state.selection;
  if (!$from.parent.canReplaceWith($from.index(), $from.index(), nodes.hard_break!)) return false;
  dispatch?.(state.tr.replaceSelectionWith(nodes.hard_break!.create()).scrollIntoView());
  return true;
});

export const clearFormatting: Command = (state, dispatch) => {
  const { from, to, empty } = state.selection;
  if (empty) return false;
  dispatch?.(state.tr.removeMark(from, to).scrollIntoView());
  return true;
};

/** Once one of our shortcuts is pressed, the browser must not also act on it, even when it does nothing here. */
const always = (command: Command): Command => (state, dispatch, view) => {
  command(state, dispatch, view);
  return true;
};
/** The same, and the change is undone separately from the typing before it. */
const ownStep = (command: Command): Command => always((state, dispatch, view) => command(state, dispatch && ((tr) => dispatch(closeHistory(tr))), view));

/** Shortcuts that also work in footnotes. */
export const FORMAT_KEYS: Record<string, Command> = {
  'Mod-b': ownStep(toggleMark(marks.bold!)),
  'Mod-i': ownStep(toggleMark(marks.italic!)),
  'Mod-u': ownStep(toggleMark(marks.underline!)),
  // Cmd+. doesn't arrive on iPadOS, and German keyboards have no Cmd+; to press.
  'Mod-Alt-ArrowUp': ownStep(toggleMark(marks.superscript!)),
  'Mod-Alt-ArrowDown': ownStep(toggleMark(marks.subscript!)),
  'Mod-.': ownStep(toggleMark(marks.superscript!)),
  'Mod-;': ownStep(toggleMark(marks.subscript!)),
  'Mod-Shift-c': ownStep(toggleMark(marks.code!)),
  'Mod-Shift-h': ownStep(toggleMark(marks.smallcaps!)),
  'Mod-\\': ownStep(clearFormatting),
};

/**
 * Undo that comes from the system and not from a key: the button of the iPad's on-screen keyboard, or its gestures.
 * The browser's own undo knows nothing of the document and would mix up the text.
 */
export function systemUndo(event: InputEvent, view: EditorView): boolean {
  const command = event.inputType === 'historyUndo' ? undo : event.inputType === 'historyRedo' ? redo : null;
  if (!command) return false;
  event.preventDefault();
  if (view.editable) command(view.state, view.dispatch);
  return true;
}

export const editorKeys: Record<string, Command> = {
  ...FORMAT_KEYS,
  'Mod-Alt-0': always(setStyle('body')),
  'Mod-Alt-1': always(setStyle('heading1')),
  'Mod-Alt-2': always(setStyle('heading2')),
  'Mod-Alt-3': always(setStyle('heading3')),
  'Mod-Shift-7': always(toggleList('ordered_list')),
  'Mod-Shift-8': always(toggleList('bullet_list')),
  'Mod-e': always(insertMath('inline')),
  'Mod-Alt-4': always(insertMath('display')),
  'Mod-Shift-m': always(insertMath('display')),
  // Cmd+Option+F, as in Word, doesn't arrive on iPadOS.
  'Mod-Alt-5': ownStep(insertFootnote),
  'Mod-Alt-f': ownStep(insertFootnote),
  'Mod-z': always(chainCommands(undoInputRule, undo)),
  'Mod-Shift-z': always(redo),
  'Mod-y': always(redo),
  'Mod-Enter': chainCommands(leaveCode, ownStep(addLine('row', 'after')), lineBreak),
  ArrowDown: chainCommands(downLeavesCode, intoEmptyLine(1)),
  ArrowUp: intoEmptyLine(-1),
  // The browser's own way stops at a list of sources, which is no text.
  'Ctrl-End': endOfText,
  'Mod-End': endOfText,
  'Cmd-ArrowDown': endOfText,
  'Shift-Enter': lineBreak,
  Enter: chainCommands(editSelectedMath, protectFromCode('back'), enterOverSelection, enterInFrontMatter, enterCodeFence, enterLeavesCode, exitCaption, splitListItem(nodes.list_item!), baseKeymap.Enter!),
  Backspace: chainCommands(undoInputRule, backspaceInEmptyCode, backspaceOverIndent, safeBackspace, protectFromCode('back'), baseKeymap.Backspace!),
  'Mod-Backspace': chainCommands(protectFromCode('back'), baseKeymap['Mod-Backspace']!),
  Delete: chainCommands(protectFromCode('forward'), baseKeymap.Delete!),
  Tab: chainCommands(tabInTable, sinkListItem(nodes.list_item!), indentCode, indentFirstLine, () => true),
  'Shift-Tab': chainCommands(goToNextCell(-1), liftListItem(nodes.list_item!), outdentCode, outdentFirstLine, () => true),
};
