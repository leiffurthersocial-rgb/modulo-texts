import type { Node } from 'prosemirror-model';
import { plainLatex } from '../citations/bibtex';
import { citationsOf, sourcesOf } from '../citations/citations';
import { shortNames } from '../citations/format';
import { toTypstFormula } from '../export/typst/formula';
import { renderMath } from '../math/render';
import { computeNumbering, referenceText } from '../numbering/numbering';
import { termsFor } from '../numbering/terms';
import { plainText, type ModuloDocument } from '../schema/document';

type Mistake = 'no-title' | 'missing-reference' | 'missing-source' | 'no-source-list' | 'no-picture' | 'no-caption' | 'empty-heading' | 'formula' | 'retracted';
type Doubt = 'not-mentioned' | 'not-cited' | 'skipped-level' | 'unfinished' | 'doubled-word' | 'typed-number';

export interface Issue {
  kind: Mistake | Doubt;
  /** Whether a reader would see that something is wrong. The others may be meant that way. */
  isMistake: boolean;
  text: string;
  /** The place in the document, if there is one. */
  from?: number;
  to?: number;
}

const DOUBTS: ReadonlySet<string> = new Set<Doubt>(['not-mentioned', 'not-cited', 'skipped-level', 'unfinished', 'doubled-word', 'typed-number']);

/** Words that are often right twice in a row. */
const TWICE = new Set(['that', 'had', 'is', 'die', 'der', 'das', 'sie', 'nous', 'vous', 'si', 'bla', 'via']);
const DOUBLED = /(?<![\p{L}\p{N}'’-])(\p{Ll}{2,})[ \u00a0]+\1(?![\p{L}\p{N}'’-])/gu;
const UNFINISHED = /(?<![\p{L}\p{N}])(?:TODO|FIXME|TBD|XXX|\?\?\?)(?![\p{L}\p{N}])/gu;
const short = (text: string) => (text.length > 60 ? `${text.slice(0, 57).trimEnd()}…` : text);

/** Looks for what is easily missed before a paper is handed in. Nothing is changed. */
export function checkDocument(document: ModuloDocument): Issue[] {
  const { body, settings, bibliography } = document;
  const issues: Issue[] = [];
  const add = (kind: Issue['kind'], text: string, from?: number, to?: number) =>
    issues.push({ kind, isMistake: !DOUBTS.has(kind), text, ...(from === undefined ? {} : { from, to: to ?? from }) });

  const terms = termsFor(settings.language);
  const numbering = computeNumbering(body, settings);
  const citations = citationsOf(document);
  const mentioned = new Set<string>();
  const cited = new Set<string>();
  let hasList = false;
  body.descendants((node) => {
    if (node.type.name === 'cross_ref') mentioned.add(String(node.attrs.target));
    if (node.type.name === 'citation') cited.add(String(node.attrs.key));
    if (node.type.name === 'bibliography') hasList = true;
  });

  const title = body.children.find((node) => node.type.name === 'title');
  if (!title || !plainText(title).trim()) add('no-title', 'The document has no title.', 1);

  const names = [...new Set([terms.figure, terms.table, terms.section, terms.equation, 'Figure', 'Fig.', 'Table', 'Section', 'Eq.', 'Equation', 'Abb.', 'Gleichung'])]
    .map((name) => name.replace('.', '\\.')).join('|');
  const typed = new RegExp(`(?<![\\p{L}\\p{N}])(?:${names})[ \\u00a0]\\(?\\d+(?:\\.\\d+)*\\)?`, 'gu');

  let level = 0;
  body.descendants((node, pos) => {
    const end = pos + node.nodeSize;
    switch (node.type.name) {
      case 'heading': {
        if (!node.content.size) add('empty-heading', 'A heading is empty.', pos + 1);
        else if (Number(node.attrs.level) > level + 1) add('skipped-level', `“${short(plainText(node))}” is a heading ${node.attrs.level}, but there is no heading ${Number(node.attrs.level) - 1} above it.`, pos + 1, end - 1);
        level = Number(node.attrs.level);
        break;
      }
      case 'figure':
      case 'table_figure': {
        const label = numbering.labels.get(String(node.attrs.id));
        const name = (label && referenceText(label, 'full', settings.language)) ?? '';
        if (node.type.name === 'figure' && !node.attrs.asset) add('no-picture', `${name} has no picture.`, pos + 2);
        if (!plainText(node.firstChild!).trim()) add('no-caption', `${name} has no caption.`, pos + 2);
        else if (!mentioned.has(String(node.attrs.id))) add('not-mentioned', `${name} is never mentioned in the text. Type @ where you write about it.`, pos + 2);
        break;
      }
      case 'cross_ref':
        if (!numbering.labels.has(String(node.attrs.target))) add('missing-reference', 'A cross-reference points to something that was deleted.', pos, end);
        break;
      case 'citation':
        if (citations.missing.has(String(node.attrs.key))) add('missing-source', `The source “${node.attrs.key}” is cited but isn’t in the list of sources.`, pos, end);
        break;
      case 'math_inline':
      case 'math_block': {
        const latex = String(node.attrs.latex);
        const display = node.type.name === 'math_block';
        if (latex.trim() && (renderMath(latex, display).error !== null || 'error' in toTypstFormula(latex, display))) add('formula', `The formula “${short(latex)}” can’t be printed.`, pos, end);
        break;
      }
      case 'code_block':
        return false;
    }
    if (node.inlineContent) inText(node, pos + 1);
    return true;
  });

  /** Looks at the plain text of one line, with a sign for everything else, so that the places fit. */
  function inText(node: Node, start: number): void {
    let text = '';
    node.forEach((child) => {
      const isCode = child.marks.some((mark) => mark.type.name === 'code');
      text += child.isText && !isCode ? child.text! : '\ufffc'.repeat(child.nodeSize);
    });
    const each = (pattern: RegExp, found: (match: string, word: string | undefined, from: number, to: number) => void) => {
      for (const match of text.matchAll(pattern)) found(match[0], match[1], start + match.index, start + match.index + match[0].length);
    };
    each(DOUBLED, (match, word, from, to) => TWICE.has(word!) || add('doubled-word', `“${match}” has the same word twice.`, from, to));
    each(UNFINISHED, (match, _word, from, to) => add('unfinished', `“${match}” is still in the text.`, from, to));
    each(typed, (match, _word, from, to) => add('typed-number', `“${match}” is typed by hand and won’t follow when numbers change. Type @ instead.`, from, to));
  }

  const { entries } = sourcesOf(bibliography);
  if ([...cited].some((key) => entries.has(key)) && !hasList) add('no-source-list', 'Sources are cited, but the document has no list of sources.');
  for (const { key, fields } of entries.values()) {
    if (cited.has(key) && /^\W*(retracted|withdrawn)\b/i.test(fields.title ?? '')) add('retracted', `The source “${short(plainLatex(fields.title!))}” was withdrawn by its publisher.`);
  }
  for (const entry of entries.values()) if (!cited.has(entry.key)) add('not-cited', `${shortNames(entry, settings.language) || entry.key} is in your sources but never cited.`);

  // What is wrong comes before what may be.
  return [...issues.filter(({ isMistake }) => isMistake), ...issues.filter(({ isMistake }) => !isMistake)];
}
