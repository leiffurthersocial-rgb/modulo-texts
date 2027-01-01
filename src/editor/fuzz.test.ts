import { fromWords } from '../math/words';
import { deleteSelection, joinBackward, liftEmptyBlock, } from 'prosemirror-commands';
import { history, redo, undo, undoDepth } from 'prosemirror-history';
import type { Node } from 'prosemirror-model';
import { AllSelection, EditorState, NodeSelection, TextSelection, type Command, type Selection, type Transaction } from 'prosemirror-state';
import { CellSelection } from 'prosemirror-tables';
import { afterAll, beforeAll, expect, test, vi } from 'vitest';
import type { Language } from '../numbering/terms';
import { schema } from '../schema/schema';
import { STYLES, enterInFrontMatter, setStyle, toggleList, type ListType, type Style, leaveCode } from './commands';
import { uniqueIds } from './ids';
import { editorKeys } from './keymap';
import { typingRules } from './inputRules';
import { type } from './testing';

/**
 * Random documents, selections and edits. Every round is decided by its seed alone, so a failure can be
 * replayed: FUZZ_SEED=<seed in the message> FUZZ_ROUNDS=1 npx vitest run src/editor/fuzz.test.ts
 */
const ROUNDS = Number(process.env.FUZZ_ROUNDS ?? 1000);
const FIRST_SEED = Number(process.env.FUZZ_SEED ?? 1);
const STEPS = 12;

const CHECKS = {
  throws: 'no edit throws',
  invalid: 'the document stays valid',
  dryRun: 'asking whether a command applies gives the same answer as running it',
  lost: 'styles and lists never lose or change text, formulas, footnotes, references or citations',
  marks: 'styles and lists keep bold, links and other marks, except in code',
  order: 'styles and lists keep the order of the text, except when front matter moves',
  styled: 'a style reaches every selected block',
  cursor: 'styles and lists leave the cursor at the same place in the text',
  headingIds: 'changing a heading level keeps its id, so references to it still work',
  typing: 'typing never removes what was already there',
  latex: 'a formula typed between dollar signs keeps its LaTeX exactly',
  undoOne: 'one undo takes back exactly one command',
  undoAll: 'undoing everything restores the starting document',
  redoAll: 'redoing everything restores the final document',
  ids: 'every element has its own id',
} as const;
type Check = keyof typeof CHECKS;

// --- Random choices -------------------------------------------------------------------------------

type Random = ReturnType<typeof randomFrom>;
function randomFrom(seed: number) {
  let state = Math.imul(seed, 0x9e3779b1) >>> 0;
  const next = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
  const int = (low: number, high: number) => low + Math.floor(next() * (high - low + 1));
  return {
    int,
    chance: (p: number) => next() < p,
    pick: <T>(list: readonly T[]): T => list[int(0, list.length - 1)]!,
    many: <T>(low: number, high: number, make: () => T): T[] => Array.from({ length: int(low, high) }, make),
  };
}

// --- Random documents -----------------------------------------------------------------------------

// Includes pieces that a typing rule could pick up.
const WORDS = ['alpha', 'beta ', ' gamma', 'x', '0', ' ', '$', ' $a', '*', ' *b', '**c', ' `d', '_', '-', '#', '1.', '“', '’', '–', 'é😀'];
const MARKS = [
  schema.mark('bold'), schema.mark('italic'), schema.mark('code'), schema.mark('superscript'), schema.mark('subscript'),
  schema.mark('underline'), schema.mark('smallcaps'), schema.mark('link', { href: 'https://example.org' }),
];
const LATEX = ['x^2', '', 'a_{i}', '\\$', "f'"];

function randomDocument(r: Random): Node {
  let count = 0;
  const ids: string[] = [];
  const id = () => {
    if (r.chance(0.2)) return null;
    ids.push(`id${count++}`);
    return ids.at(-1)!;
  };
  const text = () => schema.text(r.pick(WORDS), r.chance(0.3) ? r.pick(MARKS).addToSet(r.chance(0.3) ? [r.pick(MARKS)] : []) : []);
  const inline = (inFootnote = false): Node[] =>
    r.many(0, 4, () => {
      const kind = r.int(0, 11);
      if (kind === 0) return schema.node('hard_break');
      if (kind <= 2) return schema.node('math_inline', { latex: r.pick(LATEX) });
      if (kind === 3) return schema.node('cross_ref', { target: r.pick([...ids, 'gone']), form: r.pick(['full', 'number']) });
      if (kind === 4) return schema.node('citation', { key: r.pick(['ada', 'emmy']) });
      if (kind === 5 && !inFootnote) return schema.node('footnote', null, inline(true));
      return text();
    });
  const paragraph = () => schema.node('paragraph', null, inline());
  const code = () => {
    const content = r.many(0, 4, () => r.pick([...WORDS, '\n', '\n'])).join('');
    return schema.node('code_block', { language: r.pick(['', 'r']) }, content ? [schema.text(content)] : []);
  };
  const quote = () => schema.node('quote', null, r.many(1, 3, paragraph));
  const equation = () => schema.node('math_block', { id: id(), latex: r.pick(LATEX), numbered: r.chance(0.7) });
  const list = (depth: number): Node =>
    schema.node(r.chance(0.5) ? 'bullet_list' : 'ordered_list', null, r.many(1, 3, () =>
      schema.node('list_item', null, [
        paragraph(),
        ...r.many(0, 2, () => r.pick([paragraph, quote, code, equation, ...(depth < 3 ? [() => list(depth + 1), () => list(depth + 1)] : [])])()),
      ]),
    ));
  const caption = () => schema.node('caption', null, inline());
  const table = () => {
    const columns = r.int(1, 3);
    return schema.node('table_figure', { id: id() }, [
      caption(),
      schema.node('table', null, r.many(1, 3, () =>
        schema.node('table_row', null, Array.from({ length: columns }, () =>
          schema.node(r.pick(['table_cell', 'table_header']), { align: r.pick(['left', 'center']) }, r.many(1, 2, paragraph)),
        )),
      )),
    ]);
  };
  const heading = () => schema.node('heading', { level: r.int(1, 3), id: id() }, inline());
  const blocks = [
    paragraph, paragraph, paragraph, paragraph, heading, heading, quote, code, () => list(1), () => list(1), equation, table,
    () => schema.node('figure', { id: id(), asset: 'image' }, [caption()]),
    () => schema.node(r.pick(['toc', 'page_break', 'bibliography'])),
  ];
  const front = ['title', 'subtitle', 'authors', 'affiliation'].flatMap((name) => (r.chance(0.35) ? [schema.node(name, null, inline())] : []));
  if (r.chance(0.35)) front.push(schema.node('abstract', null, r.many(1, 3, paragraph)));
  return schema.node('doc', null, [...front, ...r.many(1, 6, () => r.pick(blocks)())]);
}

// --- Random selections ----------------------------------------------------------------------------

function randomSelection(r: Random, doc: Node): Selection {
  const texts: number[] = [];
  const nodes: number[] = [];
  const tables: number[][] = [];
  doc.descendants((node, pos) => {
    if (node.type.name === 'table') tables.push([]);
    if (node.type.name === 'table_cell' || node.type.name === 'table_header') tables.at(-1)!.push(pos);
    if (NodeSelection.isSelectable(node)) nodes.push(pos);
    if (node.isTextblock) for (let i = 0, at = pos + 1; i <= node.childCount; at += node.maybeChild(i++)?.nodeSize ?? 0) texts.push(at);
    if (node.isText && node.nodeSize > 1) texts.push(pos + r.int(1, node.nodeSize - 1));
    return node.type.name !== 'footnote';
  });
  const kind = r.int(0, 19);
  const cells = tables.length ? r.pick(tables) : [];
  if (kind === 0) return new AllSelection(doc);
  if (kind <= 3 && nodes.length) return NodeSelection.create(doc, r.pick(nodes));
  if (kind <= 5 && cells.length) return CellSelection.create(doc, r.pick(cells), r.pick(cells));
  if (!texts.length) return new AllSelection(doc);
  if (kind <= 12) return TextSelection.create(doc, r.pick(texts));
  // Selections are mostly short, and go in either direction.
  const at = r.int(0, texts.length - 1);
  return TextSelection.create(doc, texts[at]!, texts[Math.max(0, Math.min(texts.length - 1, at + r.int(-6, 6)))]!);
}

// --- What a document says -------------------------------------------------------------------------

/** One inline element as text. Formulas read the same as their source, and line breaks the same as newlines. */
function inlineText(node: Node, withMarks: boolean): string {
  const { name } = node.type;
  const content =
    node.isText ? node.text!
    : name === 'hard_break' ? '\n'
    : name === 'math_inline' ? `$${node.attrs.latex}$`
    : name === 'footnote' ? `[note:${node.children.map((child) => inlineText(child, withMarks)).join('')}]`
    : `[${name}:${JSON.stringify(node.attrs)}]`;
  return withMarks && node.marks.length ? [...content].map((char) => `<${node.marks.map((m) => m.type.name).join()}>${char}`).join('') : content;
}
const blockText = (node: Node, withMarks = false) => node.children.map((child) => inlineText(child, withMarks)).join('');

/** Everything a reader would miss if it went away, block by block. Empty and blank paragraphs don't count. */
function contents(doc: Node, withMarks = false): string[] {
  const found: string[] = [];
  doc.descendants((node) => {
    const { name } = node.type;
    // Line by line, as lines can leave a code box and paragraphs can share one.
    if (node.isTextblock) found.push(...node.children.map((child) => inlineText(child, withMarks)).join('').split(/(?:<[^>]*>)?\n/));
    else if (['math_block', 'figure', 'toc', 'page_break', 'bibliography', 'table', 'table_cell', 'table_header'].includes(name)) {
      found.push(`[${name}:${JSON.stringify(node.attrs)}]`);
    }
    return !node.isTextblock;
  });
  return found.filter((entry) => entry.trim());
}

/** The style of every textblock that the selection touches, with its text. */
function styles(doc: Node, from = 0, to = doc.content.size): { style: string; text: string }[] {
  const found: { style: string; text: string }[] = [];
  doc.nodesBetween(from, to, (node, pos, parent) => {
    // Figures and tables inside a larger selection keep their captions and cells as they are.
    if (node.type.name === 'figure' || node.type.name === 'table_figure') return false;
    if (!node.isTextblock) return true;
    const own = node.type.name === 'heading' ? `heading${node.attrs.level}` : node.type.name === 'code_block' ? 'code' : node.type.name;
    const style = own !== 'paragraph' ? own : parent!.type.name === 'quote' || parent!.type.name === 'abstract' ? parent!.type.name : 'body';
    const text = blockText(node);
    if (style !== 'code') text.split('\n').forEach((line) => found.push({ style, text: line }));
    else {
      let at = pos + 1;
      const lines = text.split('\n');
      lines.forEach((line, i) => {
        const end = at + line.length;
        // Lines that the selection only touches stay in the box.
        const touched = from === to ? at <= from && from <= end : (at < to || i === 0) && (end > from || i === lines.length - 1);
        if (touched) found.push({ style, text: line });
        at = end + 1;
      });
    }
    return pos < 0;
  });
  return found;
}

/** The text before the cursor in its line. */
const beforeCursor = ({ $from }: Selection) => blockText($from.parent.copy($from.parent.content.cut(0, $from.parentOffset))).split('\n').at(-1)!;
/** The line the cursor is in. */
const cursorLine = (selection: Selection) => beforeCursor(selection) + blockText(selection.$from.parent.copy(selection.$from.parent.content.cut(selection.$from.parentOffset))).split('\n')[0]!;

/** Every letter in the document, wherever it is stored, and every special element. */
function letters(doc: Node): Map<string, number> {
  const count = new Map<string, number>();
  const add = (key: string) => count.set(key, (count.get(key) ?? 0) + 1);
  doc.descendants((node) => {
    const source = node.isText ? node.text! : node.type.name === 'math_inline' || node.type.name === 'math_block' ? String(node.attrs.latex)
      : node.type.name === 'code_block' ? String(node.attrs.language) : '';
    for (const char of source.match(/\p{L}/gu) ?? []) add(char);
    if (node.isAtom && !node.isText) add(node.type.name);
  });
  return count;
}

function idsIn(doc: Node, kind?: string): (string | null)[] {
  const ids: (string | null)[] = [];
  doc.descendants((node) => {
    if ('id' in node.attrs && (!kind || node.type.name === kind)) ids.push(node.attrs.id as string | null);
  });
  return ids;
}

/** A document without the ids that are filled in by themselves. */
const plain = (doc: Node) =>
  JSON.stringify(doc.toJSON(), (key, value: unknown) => (key === 'id' ? undefined : value));

// --- One round ------------------------------------------------------------------------------------

const TYPED = [
  '$', '$$ ', '*', '**', '_', '`', '"', "'", '-', '--', '---', ' ', '# ', '## ', '- ', '* ', '1. ', '2. ', '> ', '``` ', '```py ',
  'abc', '$x_1$', "$f'(x)$", '**b**', '*i*', '_i_', '`c`', '"q"', ' a*b* ', '5$', '\\$',
];
const LATEX_PIECES = [
  'A', 'x', '1', ' ', '+', '^{*}', '^*', '_{i}', '_i', '{_a}', '(*,*)', "'", '"', '--', '---', '\\alpha', '\\text{it is}', '(', ')', '[*]', '**', ',',
];
const LANGUAGES: Language[] = ['en-GB', 'de-DE', 'de-CH', 'fr', 'it'];

interface Failure { seed: number; steps: number; message: string }
const failures = new Map<Check, Failure>();
const failed = new Map<Check, number>();
let now = 0;

function playRound(seed: number): void {
  const r = randomFrom(seed);
  const language = r.pick(LANGUAGES);
  const start = randomDocument(r);
  start.check();
  const log = [`start ${start}`];
  const report = (check: Check, detail: string) => {
    failed.set(check, (failed.get(check) ?? 0) + 1);
    const known = failures.get(check);
    if (!known || log.length < known.steps || (log.length === known.steps && log.join('').length < known.message.length)) {
      failures.set(check, { seed, steps: log.length, message: [`FUZZ_SEED=${seed}`, ...log, detail].join('\n  ') });
    }
  };

  // A letter on both ends, because "$5-$" is a price and "$ x$" is not a formula.
  const latex = `a${r.many(1, 6, () => r.pick(LATEX_PIECES)).join('')}b`;
  const empty = EditorState.create({ doc: schema.node('doc', null, [schema.node('paragraph')]), plugins: [typingRules(() => language)] });
  const typed = type(empty.apply(empty.tr.setSelection(TextSelection.create(empty.doc, 1))), `so $${latex}$`).doc;
  if (blockText(typed.firstChild!) !== `so $${fromWords(latex)}$` || typed.firstChild!.lastChild!.type.name !== 'math_inline') {
    report('latex', `typed $${latex}$ (${language})\n  got ${blockText(typed.firstChild!)}`);
  }

  let state = EditorState.create({ doc: start, plugins: [history(), uniqueIds(), typingRules(() => language)] });

  for (let i = 0; i < STEPS; i++) {
    state = state.apply(state.tr.setSelection(randomSelection(r, state.doc)));
    const before = state;
    const { from, to, empty } = before.selection;
    const where = `${before.selection.constructor.name} ${from}-${to}`;
    now += 1000; // Long enough for the next edit to be undone on its own.

    /** Runs a command, with and without dispatch. Returns whether it changed anything. */
    const apply = (command: Command): boolean => {
      const dry = command(before);
      let next: EditorState | null = null;
      const wet = command(before, (tr: Transaction) => (next = before.apply(tr)));
      if (dry !== wet) report('dryRun', `without dispatch: ${dry}, with dispatch: ${wet}`);
      if (!wet && next) report('dryRun', 'dispatched a change but returned false');
      if (next) state = next;
      return wet && next !== null;
    };
    const keepsContent = (command: Command, name: string, target: Style | ListType) => {
      log.push(`${where} ${name}\n    in ${before.doc}`);
      if (!apply(command)) return;
      const after = state.doc;
      const sorted = (list: string[]) => JSON.stringify([...list].sort());
      const result = `gave ${after}`;
      const toCode = target === 'code';
      const inFront = ['title', 'subtitle', 'authors', 'affiliation', 'abstract'];
      const [had, has] = [contents(before.doc), contents(after)];
      // Moved elements may be given the ids they were missing.
      const noIds = (list: string[]) => list.map((entry) => entry.replace(/"id":(null|"\w+"),/, ''));
      if (sorted(noIds(had)) !== sorted(noIds(has))) report('lost', result);
      else if (!toCode && sorted(noIds(contents(before.doc, true))) !== sorted(noIds(contents(after, true)))) report('marks', result);
      else if (!inFront.includes(target) && !inFront.includes((before.doc.resolve(from).node(1) ?? before.doc.nodeAt(from))?.type.name ?? '') && noIds(had).join('|') !== noIds(has).join('|')) {
        report('order', result);
      }
      if (target in STYLES) {
        const reached = styles(after).filter(({ style }) => style === target).map(({ text }) => text);
        const missed = styles(before.doc, from, to).filter(({ text }) => text && !reached.includes(text));
        if (missed.length) report('styled', `${result}\n  not reached: ${JSON.stringify(missed)}`);
      }
      if (empty && state.selection.$from.parent.isTextblock && cursorLine(before.selection) !== '') {
        if (beforeCursor(before.selection) !== beforeCursor(state.selection) || cursorLine(before.selection) !== cursorLine(state.selection)) {
          report('cursor', `${result}\n  cursor at ${state.selection.from}`);
        }
      }
      if (target.startsWith('heading')) {
        const gone = idsIn(before.doc, 'heading').filter((id) => id !== null && !idsIn(after, 'heading').includes(id));
        if (gone.length) report('headingIds', `${result}\n  ids gone: ${gone.join()}`);
      }
    };

    try {
      const kind = r.int(0, 15);
      const plainCommand = (command: Command, name: string) => {
        log.push(`${where} ${name}\n    in ${before.doc}`);
        apply(command);
      };
      if (kind <= 4) {
        const style = r.pick(Object.keys(STYLES) as Style[]);
        keepsContent(setStyle(style), `setStyle ${style}`, style);
      } else if (kind <= 6) {
        const list = r.pick(['bullet_list', 'ordered_list'] as const);
        keepsContent(toggleList(list), `toggleList ${list}`, list);
      } else if (kind <= 9 && before.selection instanceof TextSelection) {
        const text = r.pick(TYPED);
        log.push(`${where} type ${JSON.stringify(text)} (${language})\n    in ${before.doc}`);
        const had = letters(before.doc);
        state = type(state, text);
        if (empty) {
          const has = letters(state.doc);
          const gone = [...had].filter(([key, count]) => (has.get(key) ?? 0) < count);
          if (gone.length) report('typing', `gave ${state.doc}\n  gone: ${gone.map(([key]) => key).join()}`);
        }
      } else if (kind === 10) {
        const text = r.pick(['a', 'two words', '$', '"']);
        log.push(`${where} insertText ${text}\n    in ${before.doc}`);
        state = state.apply(state.tr.insertText(text));
      } else if (kind === 11) plainCommand(enterInFrontMatter, 'enterInFrontMatter');
      else if (kind === 12) plainCommand(r.chance(0.7) ? editorKeys.Enter! : leaveCode, 'Enter or leaveCode');
      else if (kind === 13) plainCommand(r.pick([liftEmptyBlock, joinBackward]), 'liftEmptyBlock or joinBackward');
      else if (kind === 14) plainCommand(deleteSelection, 'deleteSelection');
      else if (r.chance(0.6)) plainCommand(undo, 'undo');
      else plainCommand(redo, 'redo');

      const last = log.at(-1)!;
      if (state.doc !== before.doc && !/ (undo|redo|type|insertText)/.test(last)) {
        let undone = state;
        undo(state, (tr) => (undone = state.apply(tr)));
        if (plain(undone.doc) !== plain(before.doc)) report('undoOne', `gave ${state.doc}\n  undone ${undone.doc}`);
      }
      if (state.doc !== before.doc) {
        const ids = idsIn(state.doc);
        if (ids.includes(null) || new Set(ids).size !== ids.length) report('ids', `ids ${ids.join()}`);
      }
    } catch (error) {
      report('throws', error instanceof Error ? (error.stack ?? '').split('\n').slice(0, 9).join('\n  ') : String(error));
      return;
    }
    try {
      state.doc.check();
    } catch (error) {
      return report('invalid', `gave ${state.doc}\n  ${String(error)}`);
    }
  }

  const end = state.doc;
  log.push('undo everything');
  const depth = undoDepth(state);
  while (undo(state, (tr) => (state = state.apply(tr))));
  if (plain(state.doc) !== plain(start)) report('undoAll', `gave ${state.doc}`);
  const kept = new Set(idsIn(state.doc));
  if (idsIn(start).some((id) => id !== null && !kept.has(id))) report('undoAll', `ids ${idsIn(start).join()} became ${idsIn(state.doc).join()}`);
  log.push('redo everything');
  for (let i = 0; i < depth; i++) redo(state, (tr) => (state = state.apply(tr)));
  if (plain(state.doc) !== plain(end)) report('redoAll', `gave ${state.doc}\n  instead of ${end}`);
}

beforeAll(() => {
  // The time decides what is undone together, and the ids are random: both must be repeatable.
  vi.spyOn(Date, 'now').mockImplementation(() => now);
  let bytes = 0;
  vi.spyOn(crypto, 'getRandomValues').mockImplementation((array) => {
    const counter = ++bytes;
    const view = array as unknown as Uint8Array;
    for (let i = 0; i < view.length; i++) view[i] = Math.floor(counter / 36 ** i) % 36;
    return array;
  });
  for (let i = 0; i < ROUNDS; i++) {
    now = 1_000_000;
    playRound(FIRST_SEED + i);
  }
}, 600_000);
afterAll(() => void vi.restoreAllMocks());

test.each(Object.entries(CHECKS) as [Check, string][])('%s: %s', (check) => {
  const failure = failures.get(check);
  expect(failure && `${failed.get(check)} times in ${ROUNDS} rounds. Shortest:\n${failure.message}`).toBeUndefined();
});
