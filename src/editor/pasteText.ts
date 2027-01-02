import { t } from '../i18n';
import { closeHistory } from 'prosemirror-history';
import { Fragment, Slice, type Node } from 'prosemirror-model';
import { TextSelection, type Transaction } from 'prosemirror-state';
import type { EditorView } from 'prosemirror-view';
import { kindOfText } from '../import/latex';
import { schema } from '../schema/schema';
import { isOnlyLines } from './plugins/paste';

const { nodes } = schema;
const FRONT = ['title', 'subtitle', 'authors', 'affiliation', 'abstract'];

/** Rows of a spreadsheet, or of anything else that puts tabs between its columns. */
export function tableFromLines(text: string): Node {
  const rows = text.replace(/\r\n?/g, '\n').replace(/\n+$/, '').split('\n').map((line) => line.split('\t').map((cell) => cell.trim()));
  const isNumber = (cell: string) => /^[-+−]?[\d.,'’\u00a0 ]+%?$/.test(cell);
  const hasHeader = rows[0]!.every((cell) => cell && !isNumber(cell));
  const cell = (words: string, y: number) => nodes[y === 0 && hasHeader ? 'table_header' : 'table_cell']!.create(null, nodes.paragraph!.create(null, words ? schema.text(words) : null));
  return nodes.table_figure!.create(null, [nodes.caption!.create(), nodes.table!.create(null, rows.map((row, y) => nodes.table_row!.create(null, row.map((words) => cell(words, y)))))]);
}

/** Formulas and citations have no text of their own, and still somebody wrote them. */
function isBlank(doc: Node): boolean {
  let blank = doc.children.every((node) => node.isTextblock || node.type === nodes.abstract);
  doc.descendants((node) => void (blank &&= node.isText ? !node.text!.trim() : !node.isInline || node.type === nodes.hard_break));
  return blank;
}

interface PasteOptions {
  onNotice: (text: string) => void;
  /** Sources that came along, as BibTeX. */
  onSources: (bibliography: string) => void;
}

/** A document that is nothing but a pasted one: the title and the other lines at the start find their places. */
function wholeDocument(tr: Transaction, pasted: readonly Node[]): Transaction | null {
  if (!isBlank(tr.doc) || !pasted.some((node) => FRONT.includes(node.type.name))) return null;
  const front = FRONT.flatMap((name) => pasted.find((node) => node.type.name === name) ?? []);
  const rest = pasted.filter((node) => !front.includes(node)).map((node) => (FRONT.includes(node.type.name) && node.isTextblock ? nodes.paragraph!.create(null, node.content) : node)).filter((node) => node.type !== nodes.abstract);
  const content = Fragment.fromArray([...front, ...(rest.length ? rest : [nodes.paragraph!.create()])]);
  if (!nodes.doc!.validContent(content)) return null;
  tr.replaceWith(0, tr.doc.content.size, content);
  return tr.setSelection(TextSelection.near(tr.doc.resolve(tr.doc.content.size), -1));
}

/**
 * Pastes what is better than the plain lines it would become. LaTeX and Markdown are pasted as they are first and then
 * read, as a step of its own, so that undo gives back what was copied.
 */
export function pasteBetter(view: EditorView, html: string, text: string, slice: Slice, { onNotice, onSources }: PasteOptions): boolean {
  const { $from } = view.state.selection;
  if ($from.parent.type.spec.code) return false;
  const whole = slice.openStart <= 1 && slice.openEnd <= 1 ? wholeDocument(view.state.tr, slice.content.content) : null;
  if (html && whole) {
    view.dispatch(closeHistory(whole).scrollIntoView());
    return true;
  }
  if (html && !isOnlyLines(html)) return false;
  const kind = kindOfText(text);
  // In a caption, a footnote or a cell there is only room for lines.
  const isInText = $from.depth === 1 && $from.parent.type === nodes.paragraph;
  if (!kind || ($from.depth !== 1 && kind === 'table')) return false;
  if (kind === 'table') {
    if (!isInText) return false;
    const tr = view.state.tr.replaceSelectionWith(tableFromLines(text));
    // On in the line below the table, which may have to be made first.
    const below = tr.mapping.map($from.after());
    if (tr.doc.resolve(below).nodeAfter?.type !== nodes.paragraph) tr.insert(below, nodes.paragraph!.create());
    view.dispatch(closeHistory(tr.setSelection(TextSelection.create(tr.doc, below + 1))).scrollIntoView());
    return true;
  }

  const plain = view.state.tr.replaceSelection(slice);
  const start = plain.mapping.map(view.state.selection.from, -1);
  const end = plain.mapping.map(view.state.selection.to);
  view.dispatch(closeHistory(plain).scrollIntoView().setMeta('paste', true).setMeta('uiEvent', 'paste'));
  const pasted = view.state.doc;
  const wasBlank = isBlank(plain.before);
  void (async () => {
    const [{ readText }, { latexToText }] = await Promise.all([import('../import/text'), import('../import/latex')]);
    // Whoever has gone on writing keeps the lines.
    if (view.isDestroyed || view.state.doc !== pasted) return;
    const lost: string[] = [];
    const source = kind === 'latex' ? latexToText(text, (note) => lost.push(note)) : text;
    const { document: { body, bibliography }, notes } = readText(source, { isPart: !wasBlank });
    const blocks = body.children.filter((node) => !(node.type === nodes.figure && !node.attrs.asset) || node.textContent).map((node) => (node.type === nodes.figure ? node.type.create({ ...node.attrs, asset: '' }, node.content) : node));
    const tr = (wasBlank && wholeDocument(view.state.tr.delete(0, pasted.content.size), blocks)) || placed(view.state.tr, start, end, blocks);
    if (!tr) return;
    view.dispatch(closeHistory(tr).scrollIntoView());
    if (bibliography.trim()) onSources(bibliography);
    // That pictures have to be added by hand can be seen on the page.
    onNotice([t('{kind} was turned into text and formulas. Undo brings back what you pasted.', { kind: kind === 'latex' ? 'LaTeX' : 'Markdown' }), ...lost, ...notes].join(' '));
  })();
  return true;
}

/** Puts blocks in the place of pasted lines. The first and the last one join the text around them. */
function placed(tr: Transaction, start: number, end: number, blocks: readonly Node[]): Transaction | null {
  const text = blocks.flatMap((node) => (FRONT.includes(node.type.name) ? (node.isTextblock ? [nodes.paragraph!.create(null, node.content)] : node.children) : [node]));
  if (!text.length) return null;
  const opens = (node: Node) => (node.type === nodes.paragraph ? 1 : 0);
  tr.replaceRange(start, end, new Slice(Fragment.fromArray(text), opens(text[0]!), opens(text.at(-1)!)));
  const to = tr.mapping.map(end);
  return tr.setSelection(TextSelection.near(tr.doc.resolve(Math.min(to, tr.doc.content.size)), -1));
}
