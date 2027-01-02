import { fold, searchWords } from '../app/search';
import { t } from '../i18n';
import { toggleMark } from 'prosemirror-commands';
import { NodeSelection, type Command, type EditorState } from 'prosemirror-state';
import { isInTable, mergeCells, splitCell } from 'prosemirror-tables';
import { redo, undo } from 'prosemirror-history';
import { STYLES, activeList, activeStyle, isIndented, setStyle, toggleIndent, toggleList, type Style } from '../editor/commands';
import { toggleHeadingNumber, addLine, currentFigure, headerRow, insertBlock, insertFootnote, insertTable, linkRange, onOwnLine, removeColumn, removeFigure, removeRow, setFigureWidth, toggleNumbered } from '../editor/insert';
import { alignCells, isAligned, mergeWith, moveLine } from '../editor/tables';
import { clearFormatting } from '../editor/keymap';
import { insertMath } from '../editor/mathField';
import { schema } from '../schema/schema';

export type Panel = 'palette' | 'shortcuts' | 'settings' | 'versions' | 'link' | 'export' | 'reference' | 'describe' | 'sources' | 'check' | 'tutorials' | 'find';

/** Things an action can ask the screen around the editor to do. */
export interface Host {
  open: (panel: Panel, about?: string) => void;
  togglePreview: () => void;
  pickImage: () => void;
  /** Another picture for the selected figure. */
  replaceImage: () => void;
  saveFile: () => void;
  saveSource: (format: 'latex' | 'markdown') => void;
  /** Moves the keyboard to the toolbar, or back to the text. */
  toToolbar: () => void;
  leave: () => void;
}

export interface Action {
  id: string;
  name: string;
  /** Extra words that find it in the menus. */
  words?: string;
  /** In ProseMirror notation, such as "Mod-Shift-m". */
  keys?: string;
  /** A second shortcut, for habits from other apps. Not every keyboard or system lets it through. */
  also?: string;
  group: 'Style' | 'Insert' | 'Format' | 'Table' | 'Figure' | 'Equation' | 'Document';
  /** Offered in the "/" menu. */
  slash?: boolean;
  command?: Command;
  host?: (host: Host) => void;
  isActive?: (state: EditorState) => boolean;
}

const { marks } = schema;

const STYLE_KEYS: Partial<Record<Style, string>> = { body: 'Mod-Alt-0', heading1: 'Mod-Alt-1', heading2: 'Mod-Alt-2', heading3: 'Mod-Alt-3' };
const STYLE_WORDS: Partial<Record<Style, string>> = { body: 'paragraph text normal', heading1: 'section h1', heading2: 'subsection h2', heading3: 'subsubsection h3', quote: 'citation blockquote', code: 'program monospace', abstract: 'summary' };

const mark = (name: string, label: string, keys: string, words = '', id = name): Action => ({
  id, name: label, keys, words, group: 'Format', command: toggleMark(marks[name]!),
  isActive: ({ selection, storedMarks, doc }) =>
    selection.empty ? !!marks[name]!.isInSet(storedMarks ?? selection.$from.marks()) : doc.rangeHasMark(selection.from, selection.to, marks[name]!),
});

export const ACTIONS: Action[] = [
  ...(Object.entries(STYLES) as [Style, string][]).map(([style, name]): Action => ({
    id: style, name, group: 'Style', slash: true, words: STYLE_WORDS[style], keys: STYLE_KEYS[style],
    command: setStyle(style), isActive: (state) => activeStyle(state) === style,
  })),
  { id: 'bullets', name: 'Bulleted list', group: 'Style', slash: true, keys: 'Mod-Shift-8', words: 'points unordered', command: toggleList('bullet_list'), isActive: (s) => activeList(s) === 'bullet_list' },
  { id: 'numbers', name: 'Numbered list', group: 'Style', slash: true, keys: 'Mod-Shift-7', words: 'ordered steps', command: toggleList('ordered_list'), isActive: (s) => activeList(s) === 'ordered_list' },

  { id: 'equation', name: 'Equation', group: 'Insert', slash: true, keys: 'Mod-Alt-4', also: 'Mod-Shift-m', words: 'display math formula latex numbered', command: insertMath('display') },
  { id: 'formula', name: 'Formula in the text', group: 'Insert', slash: true, keys: 'Mod-e', words: 'inline math latex', command: insertMath('inline') },
  { id: 'figure', name: 'Figure', group: 'Insert', slash: true, words: 'image picture photo', host: (host) => host.pickImage() },
  { id: 'table', name: 'Table', group: 'Insert', slash: true, words: 'grid rows columns', command: insertTable(3, 3) },
  { id: 'footnote', name: 'Footnote', group: 'Insert', slash: true, keys: 'Mod-Alt-5', also: 'Mod-Alt-f', words: 'note', command: insertFootnote },
  { id: 'reference', name: 'Cross-reference', group: 'Insert', slash: true, words: 'see equation figure table section link @', host: (host) => host.open('reference') },
  { id: 'sources', name: 'Sources and citations', group: 'Insert', slash: true, words: 'bibtex cite citation literature zotero bibliography references', host: (host) => host.open('sources') },
  { id: 'bibliography', name: 'List of sources', group: 'Insert', slash: true, words: 'bibliography references literature', command: insertBlock('bibliography') },
  { id: 'toc', name: 'Table of contents', group: 'Insert', slash: true, words: 'outline overview', command: insertBlock('toc') },
  { id: 'pagebreak', name: 'Page break', group: 'Insert', slash: true, words: 'new page', command: insertBlock('page_break') },

  mark('bold', 'Bold', 'Mod-b', 'strong'),
  mark('italic', 'Italic', 'Mod-i', 'emphasis'),
  mark('underline', 'Underline', 'Mod-u'),
  { ...mark('superscript', 'Superscript', 'Mod-Alt-ArrowUp', 'power raised'), also: 'Mod-.' },
  { ...mark('subscript', 'Subscript', 'Mod-Alt-ArrowDown', 'index lowered'), also: 'Mod-;' },
  mark('smallcaps', 'Small caps', 'Mod-Shift-h'),
  mark('code', 'Code in the text', 'Mod-Shift-c', 'monospace', 'inline-code'),
  { id: 'link', name: 'Link', group: 'Format', keys: 'Mod-Shift-k', words: 'web address url', host: (host) => host.open('link'), isActive: (s) => s.selection.empty && linkRange(s) !== null },
  { id: 'indent', name: 'Indent the first line', group: 'Format', keys: 'Tab', words: 'paragraph tab further in', command: toggleIndent, isActive: isIndented },
  { id: 'heading-number', name: 'Heading without a number', group: 'Format', words: 'section numbering acknowledgements unnumbered', command: toggleHeadingNumber, isActive: (s) => s.selection.$from.parent.attrs.numbered === false },
  { id: 'clear', name: 'Clear formatting', group: 'Format', keys: 'Mod-\\', words: 'remove plain', command: clearFormatting },

  { id: 'row-above', name: 'Add row above', group: 'Table', words: 'insert', command: addLine('row', 'before') },
  { id: 'row-add', name: 'Add row below', group: 'Table', words: 'insert', command: addLine('row', 'after') },
  { id: 'column-left', name: 'Add column to the left', group: 'Table', words: 'insert', command: addLine('column', 'before') },
  { id: 'column-add', name: 'Add column to the right', group: 'Table', words: 'insert', command: addLine('column', 'after') },
  { id: 'row-up', name: 'Move row up', group: 'Table', words: 'order sort', command: moveLine('row', -1) },
  { id: 'row-down', name: 'Move row down', group: 'Table', words: 'order sort', command: moveLine('row', 1) },
  { id: 'column-back', name: 'Move column to the left', group: 'Table', words: 'order', command: moveLine('column', -1) },
  { id: 'column-forward', name: 'Move column to the right', group: 'Table', words: 'order', command: moveLine('column', 1) },
  { id: 'row-delete', name: 'Delete row', group: 'Table', command: removeRow },
  { id: 'column-delete', name: 'Delete column', group: 'Table', command: removeColumn },
  { id: 'header-row', name: 'Header row', group: 'Table', words: 'heading', command: headerRow },
  { id: 'merge', name: 'Merge cells', group: 'Table', words: 'join combine', command: mergeCells },
  { id: 'merge-right', name: 'Merge with the cell on the right', group: 'Table', words: 'join combine', command: mergeWith('right') },
  { id: 'merge-below', name: 'Merge with the cell below', group: 'Table', words: 'join combine', command: mergeWith('below') },
  { id: 'split', name: 'Split cell', group: 'Table', command: splitCell },
  ...(['left', 'center', 'right'] as const).map((align): Action => ({ id: `align-${align}`, name: `Align ${align}`, group: 'Table', words: 'column numbers cell', command: alignCells(align), isActive: isAligned(align) })),
  { id: 'table-delete', name: 'Delete table', group: 'Table', words: 'remove', command: removeFigure },

  ...([['small', 'Small figure', 40], ['medium', 'Medium figure', 70], ['full', 'Full width figure', 100]] as const).map(([id, name, width]): Action => ({
    id: `figure-${id}`, name, group: 'Figure', words: 'size picture image', command: setFigureWidth(width), isActive: (s) => currentFigure(s)?.node.attrs.width === width,
  })),
  { id: 'figure-replace', name: 'Replace the picture', group: 'Figure', words: 'change exchange swap image', host: (host) => host.replaceImage() },
  { id: 'figure-describe', name: 'Describe for screen readers', group: 'Figure', words: 'alt alternative text accessibility', host: (host) => host.open('describe') },
  { id: 'figure-delete', name: 'Delete figure', group: 'Figure', words: 'remove picture image', command: removeFigure },
  { id: 'equation-number', name: 'Number this equation', group: 'Equation', words: 'numbered', command: toggleNumbered, isActive: (s) => s.selection instanceof NodeSelection && s.selection.node.attrs.numbered === true },

  { id: 'preview', name: 'Page preview', group: 'Document', keys: 'Mod-p', words: 'print pages view', host: (host) => host.togglePreview() },
  { id: 'export', name: 'Export PDF', group: 'Document', keys: 'Mod-Shift-e', words: 'share download print save', host: (host) => host.open('export') },
  { id: 'save', name: 'Save a copy as a file', group: 'Document', keys: 'Mod-s', words: 'modulo backup download', host: (host) => host.saveFile() },
  { id: 'latex', name: 'Save as LaTeX', group: 'Document', words: 'tex export journal overleaf source', host: (host) => host.saveSource('latex') },
  { id: 'markdown', name: 'Save as Markdown', group: 'Document', words: 'md export text obsidian', host: (host) => host.saveSource('markdown') },
  { id: 'find', name: 'Find and replace', group: 'Document', keys: 'Mod-Alt-s', also: 'Mod-f', words: 'search exchange swap word', host: (host) => host.open('find') },
  { id: 'check', name: 'Check the document', group: 'Document', words: 'proofread problems mistakes errors missing references submit hand in', host: (host) => host.open('check') },
  { id: 'tutorials', name: 'Tutorials', group: 'Document', words: 'help guide learn how manual explain', host: (host) => host.open('tutorials') },
  { id: 'settings', name: 'Settings', group: 'Document', words: 'document font size margins paper language template format spacing columns dark light spelling', host: (host) => host.open('settings') },
  { id: 'versions', name: 'Earlier versions', group: 'Document', words: 'history restore backup', host: (host) => host.open('versions') },
  { id: 'undo', name: 'Undo', group: 'Document', keys: 'Mod-z', command: undo },
  { id: 'redo', name: 'Redo', group: 'Document', keys: 'Mod-Shift-z', command: redo },
  { id: 'palette', name: 'Find an action', group: 'Document', keys: 'Mod-k', words: 'command palette search', host: (host) => host.open('palette') },
  { id: 'toolbar', name: 'Go to the toolbar', group: 'Document', keys: 'F6', words: 'buttons menu focus', host: (host) => host.toToolbar() },
  { id: 'shortcuts', name: 'Keyboard shortcuts', group: 'Document', keys: 'Mod-Alt-k', also: 'Mod-/', words: 'cheat sheet help', host: (host) => host.open('shortcuts') },
  { id: 'library', name: 'All documents', group: 'Document', words: 'library close back', host: (host) => host.leave() },
];

// Names are kept in English and shown in the language of the app. The search knows both.
for (const action of ACTIONS) {
  const { name, words } = action;
  Object.defineProperties(action, {
    name: { enumerable: true, get: () => t(name) },
    words: { enumerable: true, get: () => [words, t(`search: ${name}`).replace(`search: ${name}`, ''), name.toLowerCase()].filter(Boolean).join(' ') },
  });
}

export const actionById = (id: string): Action => {
  const action = ACTIONS.find((candidate) => candidate.id === id);
  if (!action) throw new Error(`No action "${id}"`);
  return action;
};

export const keysOf = ({ keys, also }: Action): string[] => [keys, also].filter((own) => own !== undefined);

const isApple = typeof navigator !== 'undefined' && /Mac|iPad|iPhone/.test(navigator.platform);

export function showKeys(keys: string): string {
  const names: Record<string, string> = isApple
    ? { Mod: '⌘', Shift: '⇧', Alt: '⌥' }
    : { Mod: t('Ctrl'), Shift: t('Shift'), Alt: 'Alt' };
  names.Enter = t('Enter');
  names.ArrowUp = '↑';
  names.ArrowDown = '↓';
  const parts = keys.split(/-(?=.)/).map((key) => names[key] ?? (key.length === 1 ? key.toUpperCase() : key));
  return parts.join(isApple ? '\u2009' : '+');
}

/** Actions that fit a search, best first. An empty search gives all of them in order. */
export function searchActions(actions: Action[], query: string): Action[] {
  const wanted = searchWords(query);
  const score = ({ name, words = '' }: Action) => {
    const own = fold(name);
    const others = fold(words).split(' ');
    let total = 0;
    for (const word of wanted) {
      if (own.startsWith(word)) total += 0;
      else if (own.includes(` ${word}`)) total += 1;
      else if (others.some((other) => other.startsWith(word))) total += 2;
      else if (own.includes(word)) total += 3;
      else return Infinity;
    }
    return total;
  };
  return actions
    .map((action) => ({ action, rank: score(action) }))
    .filter(({ rank }) => rank < Infinity)
    .sort((a, b) => a.rank - b.rank)
    .map(({ action }) => action);
}

/** Actions that can be used right now. */
export const usable = (actions: Action[], state: EditorState): Action[] =>
  actions.filter((action) => {
    if (action.group === 'Table' && !isInTable(state)) return false;
    if (action.group === 'Figure' && currentFigure(state)?.node.type.name !== 'figure') return false;
    return !action.command || onOwnLine(action.command)(state) || action.isActive?.(state);
  });

/** Whether a key press is a shortcut, exactly as written. A shortcut without Shift doesn't fire with it. */
export function isShortcut(event: Pick<KeyboardEvent, 'key' | 'metaKey' | 'ctrlKey' | 'shiftKey' | 'altKey'> & { code?: string }, keys: string, apple = isApple): boolean {
  const parts = keys.split(/-(?=.)/);
  const key = parts.pop()!;
  const [mod, other] = apple ? [event.metaKey, event.ctrlKey] : [event.ctrlKey, event.metaKey];
  // On Apple devices, Option turns letters into special characters.
  const pressed = (apple && event.altKey && /^Key([A-Z])$/.exec(event.code ?? '')?.[1]) || event.key;
  return pressed.toLowerCase() === key.toLowerCase() && !other && mod === parts.includes('Mod') && event.shiftKey === parts.includes('Shift') && event.altKey === parts.includes('Alt');
}
