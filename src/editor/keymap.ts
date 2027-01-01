import { baseKeymap, chainCommands, exitCode, toggleMark } from 'prosemirror-commands';
import { redo, undo } from 'prosemirror-history';
import { undoInputRule } from 'prosemirror-inputrules';
import { liftListItem, sinkListItem, splitListItem } from 'prosemirror-schema-list';
import { NodeSelection, type Command } from 'prosemirror-state';
import { addRowAfter, goToNextCell, isInTable } from 'prosemirror-tables';
import { schema } from '../schema/schema';
import { enterInFrontMatter, setStyle, toggleList } from './commands';
import { exitCaption, insertFootnote, safeBackspace } from './insert';
import { insertMath, openMath } from './mathField';

const { nodes, marks } = schema;

/** "```python" and Return start a code block, as in Markdown. */
const enterCodeFence: Command = (state, dispatch) => {
  const { $from, empty } = state.selection;
  const match = /^```([a-z]*)$/.exec($from.parent.textContent);
  if (!empty || !match || $from.parent.type !== nodes.paragraph || $from.parentOffset !== $from.parent.content.size) return false;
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

const indentCode: Command = (state, dispatch) => {
  if (state.selection.$from.parent.type !== nodes.code_block) return false;
  dispatch?.(state.tr.insertText('    ').scrollIntoView());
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

export const editorKeys: Record<string, Command> = {
  'Mod-b': always(toggleMark(marks.bold!)),
  'Mod-i': always(toggleMark(marks.italic!)),
  'Mod-u': always(toggleMark(marks.underline!)),
  'Mod-.': always(toggleMark(marks.superscript!)),
  'Mod-;': always(toggleMark(marks.subscript!)),
  'Mod-Shift-c': always(toggleMark(marks.code!)),
  'Mod-Shift-h': always(toggleMark(marks.smallcaps!)),
  'Mod-\\': always(clearFormatting),
  'Mod-Alt-0': always(setStyle('body')),
  'Mod-Alt-1': always(setStyle('heading1')),
  'Mod-Alt-2': always(setStyle('heading2')),
  'Mod-Alt-3': always(setStyle('heading3')),
  'Mod-Shift-7': always(toggleList('ordered_list')),
  'Mod-Shift-8': always(toggleList('bullet_list')),
  'Mod-e': always(insertMath('inline')),
  'Mod-Shift-m': always(insertMath('display')),
  'Mod-Alt-f': always(insertFootnote),
  'Mod-z': always(undo),
  'Mod-Shift-z': always(redo),
  'Mod-y': always(redo),
  'Mod-Enter': lineBreak,
  'Shift-Enter': lineBreak,
  Enter: chainCommands(editSelectedMath, enterInFrontMatter, enterCodeFence, exitCaption, splitListItem(nodes.list_item!), baseKeymap.Enter!),
  Backspace: chainCommands(undoInputRule, safeBackspace, baseKeymap.Backspace!),
  Tab: chainCommands(tabInTable, sinkListItem(nodes.list_item!), indentCode, () => true),
  'Shift-Tab': chainCommands(goToNextCell(-1), liftListItem(nodes.list_item!), () => true),
};
