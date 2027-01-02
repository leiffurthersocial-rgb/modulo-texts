import { sayMathError } from '../math/say';
import { t } from '../i18n';
import { parseBibtex } from '../citations/bibtex';
import createMarkdown from 'markdown-it';
import type { MarkdownIt, StateBlock, StateInline, Token } from 'markdown-it';
import footnotes from 'markdown-it-footnote';
import type { Mark, Node } from 'prosemirror-model';
import { renderMath } from '../math/render';
import { ABSTRACT, SOURCES, termsFor } from '../numbering/terms';
import type { ModuloDocument } from '../schema/document';
import { isSafeLink, schema } from '../schema/schema';
import { DEFAULT_SETTINGS, FONTS, FORMATS, LANGUAGES, normalizeSettings, type Format, type DocumentSettings } from '../schema/settings';
import { readHeader } from './header';

/**
 * Reads the text form of a document: Markdown with LaTeX formulas and a few additions, described for AI assistants in
 * public/modulo-rules.md. Any text can be read. What isn't understood stays in the document as it was written.
 */
export interface ImportedText {
  document: ModuloDocument;
  /** Pictures the text names, by the temporary id they have in the document. */
  pictures: Map<string, string>;
  /** What the writer should look at, in words for people. */
  notes: string[];
}

interface Attributes {
  id: string | null;
  width: number | null;
  /** As in Pandoc: {.unnumbered} or {-}. */
  unnumbered?: boolean;
  /** {.section}: only a heading, even if it is called "Abstract" or "References". */
  section?: boolean;
}

/** What can stand in names and keys: letters of any language, digits and a few signs. */
const NAME = '[\\p{L}\\p{N}_](?:[\\p{L}\\p{N}_:.-]*[\\p{L}\\p{N}_])?';
const KEY = '[\\p{L}\\p{N}_](?:[\\p{L}\\p{N}_:.+/-]*[\\p{L}\\p{N}_])?';
const IS_ATTRIBUTE = new RegExp(`^(?:-|#${NAME}|\\.[A-Za-z][\\w-]*|[A-Za-z][\\w-]*=(?:"[^"]*"|[^\\s"=,]+))$`, 'u');

/** Reads what stands between braces. Null if it is something else, such as a set. */
function attributes(source: string): Attributes | null {
  const parts = source.match(/[\w-]+="[^"]*"|\S+/g) ?? [];
  if (!parts.every((part) => IS_ATTRIBUTE.test(part)) || !parts.some((part) => /^[#.]|^width=|^-$/.test(part))) return null;
  const width = /(?:^|\s)width="?(\d+(?:\.\d+)?)/.exec(source);
  return { id: parts.find((part) => part.startsWith('#'))?.slice(1) ?? null, width: width ? Number(width[1]) : null, ...(parts.some((part) => part === '-' || part === '.unnumbered') && { unnumbered: true }), ...(parts.some((part) => part === '.section') && { section: true }) };
}
/** Takes {#name width=70%} or \label{name} off the end of a line. */
function withoutAttributes(line: string): { text: string; found: Attributes } {
  const label = /\\label\{([^{}]+)\}\s*$/.exec(line);
  if (label) return { text: line.slice(0, label.index).trimEnd(), found: { id: label[1]!, width: null } };
  const match = /\{([^{}]*)\}\s*$/.exec(line);
  const found = match && attributes(match[1]!);
  return match && found ? { text: line.slice(0, match.index).trimEnd(), found } : { text: line, found: { id: null, width: null } };
}

// The parser

const ENVIRONMENT = /^\\begin\{(equation|align|alignat|gather|multline|eqnarray)(\*?)\}/;

function mathBlock(state: StateBlock, startLine: number, endLine: number, silent: boolean): boolean {
  const lineAt = (n: number) => state.src.slice(state.bMarks[n]! + state.tShift[n]!, state.eMarks[n]!);
  const first = lineAt(startLine);
  const environment = ENVIRONMENT.exec(first);
  const open = first.startsWith('$$') ? '$$' : first.startsWith('\\[') ? '\\[' : environment ? '' : null;
  if (open === null) return false;
  const close = open === '$$' ? '$$' : open === '\\[' ? '\\]' : `\\end{${environment![1]}${environment![2]}}`;
  const lines: string[] = [];
  let rest: string | null = null;
  let line = startLine;
  for (; line < endLine; line++) {
    if (line > startLine && state.sCount[line]! < state.blkIndent && lineAt(line)) break;
    const text = line === startLine ? first.slice(open.length) : lineAt(line);
    const end = text.indexOf(close);
    if (end >= 0) {
      lines.push(text.slice(0, end) + (environment ? close : ''));
      rest = text.slice(end + close.length);
      break;
    }
    lines.push(text);
  }
  if (rest === null) return false;
  // Words after the formula: it is a formula within a sentence.
  const { text: behind, found } = withoutAttributes(rest);
  if (!/^\s*[.,;:]?\s*$/.test(behind)) return false;
  lines.push(behind.trim());
  if (silent) return true;
  let latex = lines.join('\n').trim();
  latex = latex.replace(/\\label\{([^{}]+)\}/g, (_all, name: string) => {
    found.id ??= name;
    return '';
  });
  if (environment && /^(equation|multline)$/.test(environment[1]!)) latex = latex.replace(/^\\begin\{[^}]+\}/, '').replace(/\\end\{[^}]+\}$/, '');
  latex = latex.replace(/\{eqnarray(\*?)\}/g, '{align$1}').replace(/\n\s*\n/g, '\n').trim();
  const token = state.push('math_block', '', 0);
  token.content = latex;
  token.meta = { ...found, numbered: found.id !== null || (environment !== null && !environment[2]) };
  state.line = line + 1;
  return true;
}

/** A formula between dollar signs. Not "$5 and $6", and not "\$". */
const DOLLARS = '\\$\\$[^$]+\\$\\$|\\$(?![\\s$])(?:\\\\[^]|[^\\\\$])*?(?:[^\\s\\\\]|\\\\[^])\\$(?!\\d)';
const DOLLARS_HERE = new RegExp(`^(?:${DOLLARS})`);

function mathInline(state: StateInline, silent: boolean): boolean {
  const rest = state.src.slice(state.pos, state.posMax);
  const dollars = DOLLARS_HERE.exec(rest)?.[0];
  const match = dollars ? [dollars, dollars.replace(/^\$+|\$+$/g, '')] : /^\\\(([^]+?)\\\)/.exec(rest) ?? /^\\\[([^]+?)\\\]/.exec(rest);
  if (!match) return false;
  // "\[1\]" and "\[sic\]" are how brackets are written in Markdown.
  if (!dollars && !/\\[a-zA-Z]|(?<!\\)[\^_]/.test(match[1]!) && (rest[1] === '[' || /^\s*(?:[\d\s,.–-]+|\p{L}{3,}[^=+<>]*)\s*$/u.test(match[1]!))) return false;
  if (!silent) state.push('math_inline', '', 0).content = match[1]!.replace(/\s*\n\s*/g, ' ').replaceAll(BAR, '|').trim();
  state.pos += match[0]!.length;
  return true;
}

const GROUP = new RegExp(`^\\[@${KEY}(?:\\s*[;,]\\s*@${KEY})*(,\\s+[^\\]@\\[\\n]{1,40})?\\]`, 'u');
const ALONE = new RegExp(`^\\[-@(${NAME})\\]`, 'u');
const BARE = new RegExp(`^@(${NAME})`, 'u');
const KEYS = new RegExp(`@(${KEY})`, 'gu');

function reference(state: StateInline, silent: boolean): boolean {
  const before = state.src[state.pos - 1] ?? ' ';
  const rest = state.src.slice(state.pos, state.posMax);
  const push = (content: string, markup: string, meta: { number: boolean; bracketed: boolean; page?: string; named?: boolean }) => {
    if (silent) return;
    const token = state.push('reference', '', 0);
    token.content = content;
    token.markup = markup;
    token.meta = meta;
  };
  let length: number;
  // [@one; @two], [@one, p. 3] and \cite{one,two}
  const group = GROUP.exec(rest);
  const cite = /^\\cite([pt]|author|year|alp)?\*?((?:\[[^\]]*\])*)\{([^{}]+)\}/.exec(rest);
  const latex = /^\\(eq|auto|c|C)?ref\{([^{}]+)\}/.exec(rest);
  const alone = ALONE.exec(rest);
  const bare = /[\p{L}\p{N}_.]/u.test(before) ? null : BARE.exec(rest);
  if (group || cite) {
    const keys = cite ? cite[3]!.split(',').map((key) => key.trim()).filter(Boolean) : [...group![0].matchAll(KEYS)].map((match) => match[1]!);
    if (!keys.length) return false;
    const all = (group ?? cite)![0];
    // With two places, as in \cite[see][12]{key}, the second one is the page.
    const places = [...(cite?.[2] ?? '').matchAll(/\[([^\]]*)\]/g)].map((match) => match[1]!);
    const page = (group?.[1]?.replace(/^,\s+/, '') ?? places.at(-1) ?? '').replaceAll('~', '\u00a0').trim();
    const named = cite?.[1] === 't';
    keys.forEach((key, i) => push(key, keys.length === 1 ? all : `${i ? '' : '['}@${key}${i < keys.length - 1 ? '; ' : `${page && `, ${page}`}]`}`, { number: false, bracketed: true, page: i === keys.length - 1 ? page : '', named }));
    length = all.length;
  } else if (latex) {
    push(latex[2]!, latex[0], { bracketed: false, number: !/^(auto|c|C)$/.test(latex[1] ?? '') });
    length = latex[0].length;
  } else if (alone) {
    push(alone[1]!, alone[0], { bracketed: false, number: true });
    length = alone[0].length;
  } else if (bare && bare[1]!.length > 1) {
    push(bare[1]!, bare[0], { bracketed: false, number: false });
    length = bare[0].length;
  } else return false;
  state.pos += length;
  return true;
}

/** {#name width=70%} right behind a picture. */
function pictureAttributes(state: StateInline, silent: boolean): boolean {
  if (state.src[state.pos] !== '{' || state.pending.trim()) return false;
  const picture = state.tokens.at(-1);
  const match = picture?.type === 'image' ? /^\{([^{}]*)\}/.exec(state.src.slice(state.pos, state.posMax)) : null;
  const found = match && attributes(match[1]!);
  if (!match || !found) return false;
  if (!silent) {
    picture!.meta = { ...found };
    state.pending = '';
  }
  state.pos += match[0].length;
  return true;
}

function small(state: StateInline, silent: boolean): boolean {
  const match = /^(\^|~)([^\s^~]+)\1(?!\1)/.exec(state.src.slice(state.pos, state.posMax));
  if (!match || state.src[state.pos - 1] === match[1]) return false;
  if (!silent) {
    const name = match[1] === '^' ? 'superscript' : 'subscript';
    state.push('mark_open', '', 1).meta = { name };
    state.push('text', '', 0).content = match[2]!;
    state.push('mark_close', '', -1).meta = { name };
  }
  state.pos += match[0].length;
  return true;
}

/** [words]{.underline} and [words]{.smallcaps} */
function span(state: StateInline, silent: boolean): boolean {
  if (state.src[state.pos] !== '[') return false;
  const end = state.md.helpers.parseLinkLabel(state, state.pos);
  const match = end < 0 ? null : /^\{\.(underline|ul|smallcaps|sc)\}/.exec(state.src.slice(end + 1, state.posMax));
  if (!match) return false;
  const after = end + 1 + match[0].length;
  if (!silent) {
    const name = match[1]!.startsWith('u') ? 'underline' : 'smallcaps';
    const max = state.posMax;
    state.push('mark_open', '', 1).meta = { name };
    state.pos += 1;
    state.posMax = end;
    state.md.inline.tokenize(state);
    state.posMax = max;
    state.push('mark_close', '', -1).meta = { name };
  }
  state.pos = after;
  return true;
}

function createParser(): MarkdownIt {
  const md = createMarkdown({ html: true, linkify: true }).use(footnotes);
  md.linkify.set({ fuzzyLink: false, fuzzyEmail: false });
  // An indented line is not code, and a formula or reference is found before its signs are taken for emphasis.
  md.disable(['code', 'html_block', 'footnote_tail', 'strikethrough']);
  // Kept apart, so that a quotation mark or dash behind a backslash stays as it was typed.
  md.disable('text_join');
  md.block.ruler.before('fence', 'math_block', mathBlock, { alt: ['paragraph', 'reference', 'blockquote', 'list'] });
  md.inline.ruler.before('escape', 'math_inline', mathInline);
  md.inline.ruler.before('escape', 'cross_reference', reference);
  md.inline.ruler.after('footnote_inline', 'small', small);
  md.inline.ruler.before('link', 'span', span);
  md.inline.ruler.before('escape', 'picture_attributes', pictureAttributes);
  md.core.ruler.before('inline', 'attributes', ({ tokens }) => {
    tokens.forEach((token, i) => {
      const inside = tokens[i - 1]?.type;
      if (token.type !== 'inline' || (inside !== 'heading_open' && inside !== 'paragraph_open')) return;
      if (inside === 'paragraph_open' && /^!\[/.test(token.content)) return; // A picture takes its own.
      if (inside === 'paragraph_open' && !TABLE_CAPTION.test(token.content.replace(/^[*_]+/, '')) && !/^[^\n]*:\s/.test(token.content)) return;
      const { text, found } = withoutAttributes(token.content);
      token.content = text;
      token.meta = { ...found };
    });
  });
  return md;
}
let parser: MarkdownIt | undefined;

// The document

/** A kind of place, and what it may hold. */
type Room = 'page' | 'list' | 'quote';

const HTML_MARKS: Record<string, string> = { b: 'bold', strong: 'bold', i: 'italic', em: 'italic', u: 'underline', ins: 'underline', sup: 'superscript', sub: 'subscript', code: 'code' };
const KINDS = /^(eq|equation|fig|figure|tab|tbl|table|sec|section)[-:_.]/i;
const KIND_WORDS = /(?:^|[\s(])(?:eqs?\.?|equations?|gl\.?|gleichung(?:en)?|éq\.?|équations?|equazion[ei]|figs?\.?|figures?|abb\.?|abbildung(?:en)?|figur[ae]|tables?|tab\.?|tabellen?|tableaux?|tabell[ae]|sections?|sec\.?|abschnitte?|sezion[ei]|kapitel)\s$/i;
/** "Table 1: " and "Figure 2 – " in front of a caption, and ": ", which Pandoc uses for tables. */
const TABLE_CAPTION = /^\s*(?:(?:table|tabelle|tableau|tabella|tbl|tab\.?)\s*\d*\s*(?:[:.]|\s[–—-])[*_]*|:)\s+(?=\S)/i;
const FIGURE_CAPTION = /^\s*(?:figure|fig\.?|abbildung|abb\.?|figura)\s*\d*\s*(?:[:.]|\s[–—-])[*_]*\s+(?=\S)/i;


class Reader {
  /** Headings that are nothing else, whatever they are called. */
  readonly sections = new Set<Node>();
  readonly notes: string[] = [];
  readonly pictures = new Map<string, string>();
  private readonly md = (parser ??= createParser());
  private readonly ids = new Set<string>();
  private known = new Set<string>();
  /** The sources that were given as BibTeX. */
  bibliography = '';
  private sources: ReadonlyMap<string, unknown> = new Map();
  private cited = new Set<string>();
  get cites(): boolean { return this.cited.size > 0; }
  /** Shared by all parts of the document, so that a footnote can be written anywhere. */
  private readonly env: { footnotes?: { list?: { label?: string; content?: string; tokens?: Token[] }[] }; references?: Record<string, { href: string; title: string }> } = {};
  private notesByLabel = new Map<string, Token[]>();
  private used = new Set<string>();
  private readonly addresses = new Set<string>();
  private readonly twice: [string, Token[]][] = [];
  private after: Node[] = [];

  constructor(private readonly language: DocumentSettings['language']) {}

  note(text: string): void {
    if (!this.notes.includes(text)) this.notes.push(text);
  }

  blocks(source: string, room: Room = 'page'): Node[] {
    const all = this.md.parse(source, this.env);
    const isBibtex = (token: Token) => token.type === 'fence' && (/^(bibtex|biblatex|bib)\b/i.test(token.info.trim()) || (/^(text|txt|latex|tex)?$/i.test(token.info.trim()) && /^\s*@[a-z]+\s*\{[^{}]*,/i.test(token.content)));
    const given = all.filter(isBibtex).map((token) => token.content.trim());
    if (given.length) {
      this.bibliography = [this.bibliography, ...given].filter(Boolean).join('\n\n');
      const { entries, problems } = parseBibtex(this.bibliography);
      this.sources = entries;
      problems.forEach((problem) => this.note(problem));
    }
    const tokens = all.filter((token) => !isBibtex(token));
    for (const token of tokens.flatMap((each) => [each, ...(each.children ?? [])])) {
      const id = (token.meta as Partial<Attributes> | null)?.id;
      if (typeof id === 'string') this.known.add(id);
      if (token.type === 'link_open') this.addresses.add(String(token.attrGet('href')));
      if (token.type === 'image') this.addresses.add(String(token.attrGet('src')));
    }
    const made = this.row(this.takeNotes(tokens), room);
    return room === 'page' ? made : [...made, ...this.after.splice(0)];
  }

  line(source: string): Node[] {
    return this.inline(this.md.parseInline(source.replace(/\s*\n\s*/g, ' '), this.env)[0]?.children ?? []);
  }

  /** Footnotes written apart from the text, as [^1]: … */
  private takeNotes(tokens: Token[]): Token[] {
    const rest: Token[] = [];
    let note: Token[] | null = null;
    for (const token of tokens) {
      if (token.type === 'footnote_reference_open') {
        const { label } = token.meta as { label: string };
        note = [];
        if (!this.notesByLabel.has(label)) this.notesByLabel.set(label, note);
        else this.twice.push([label, note]);
      } else if (token.type === 'footnote_reference_close') note = null;
      else (note ?? rest).push(token);
    }
    return rest;
  }

  private id(wanted: string | null | undefined): string | null {
    if (!wanted) return null;
    if (this.ids.has(wanted)) {
      this.note(t('The name “{name}” is used more than once. References go to the first place.', { name: wanted }));
      return null;
    }
    this.ids.add(wanted);
    return wanted;
  }

  private formula(latex: string, display: boolean): string {
    const { error } = latex ? renderMath(latex, display) : { error: null };
    if (error) this.note(t('This formula can’t be read ({error}): {source}', { error: sayMathError(error), source: latex.length > 60 ? `${latex.slice(0, 59)}…` : latex }));
    return latex;
  }

  /** Blocks in a row. Ones the place can't hold are put behind it or changed into something it can. */
  private row(tokens: Token[], room: Room): Node[] {
    const out: Node[] = [];
    let waiting: { nodes: Node[]; id: string | null } | null = null;
    for (let i = 0; i < tokens.length; ) {
      const end = closing(tokens, i);
      const token = tokens[i]!;
      const inside = tokens.slice(i + 1, end);
      const next = end + 1;
      // A caption stands in the line above its table, or in the line below.
      if (token.type === 'paragraph_open' && room === 'page') {
        const last = out.at(-1);
        const isAbove = tokens[next]?.type === 'table_open';
        const beside = isAbove || (last?.type.name === 'table_figure' && !last.firstChild!.childCount);
        const caption = beside ? this.caption(inside[0]!, TABLE_CAPTION) : null;
        if (caption) {
          const id = (inside[0]!.meta as Attributes | null)?.id ?? null;
          if (isAbove) waiting = { nodes: caption, id };
          else out.push(tableFigure(this.id(id), caption, out.pop()!.lastChild!));
          i = next;
          continue;
        }
        // A picture has its caption in brackets. Many write it once more below.
        const below = last?.type.name === 'figure' && tokens[i - 1]?.type === 'paragraph_close' ? this.caption(inside[0]!, FIGURE_CAPTION) : null;
        if (below && (isMarked(inside[0]!.content) || sameWords(below, last!.firstChild!.children))) {
          out.push(withCaption(out.pop()!, below));
          i = next;
          continue;
        }
      }
      if (token.type === 'table_open') {
        const table = this.table(inside);
        const made = tableFigure(this.id(waiting?.id), waiting?.nodes ?? [], table);
        waiting = null;
        if (room === 'page') out.push(made);
        else this.after.push(made);
      } else out.push(...this.block(token, inside, room));
      if (room === 'page') out.push(...this.after.splice(0));
      i = next;
    }
    return out;
  }

  /** The words of a caption without "Table 1:" in front of them, or null if the line isn't one. */
  private caption(content: Token, start: RegExp): Node[] | null {
    if (start === TABLE_CAPTION && /^Table:$/.test(content.content.trim())) return [];
    if (!start.test(content.content.replace(/^[*_]+/, ''))) return null;
    const nodes = this.inline(content.children ?? []);
    let length = start.exec(nodes.map((node) => node.text ?? '\ufffc').join(''))?.[0].length ?? 0;
    if (!length) return null;
    // Bold or italic as a whole is only how a caption is set apart.
    const common = nodes.reduce<readonly Mark[]>((marks, node) => marks.filter((mark) => mark.isInSet(node.marks)), nodes[0]!.marks).filter((mark) => /^(bold|italic)$/.test(mark.type.name));
    const rest: Node[] = [];
    for (const node of nodes) {
      const cut = node.isText ? Math.min(length, node.text!.length) : 0;
      length -= cut;
      if (!node.isText || cut < node.text!.length) rest.push((cut ? node.cut(cut) : node).mark(node.marks.filter((mark) => !common.includes(mark))));
    }
    return trimmed(rest);
  }

  private block(token: Token, inside: Token[], room: Room): Node[] {
    const meta = (token.type === 'heading_open' || token.type === 'paragraph_open' ? inside[0]?.meta : token.meta) as (Attributes & { numbered?: boolean }) | null;
    switch (token.type) {
      case 'heading_open': {
        const content = this.inline(inside[0]?.children ?? []);
        if (room !== 'page') return [schema.node('paragraph', null, content.map((node) => node.mark(schema.mark('bold').addToSet(node.marks))))];
        const heading = schema.node('heading', { level: Math.min(3, Number(token.tag.slice(1))), id: this.id(meta?.id), numbered: !meta?.unnumbered }, content);
        if (meta?.section) this.sections.add(heading);
        return [heading];
      }
      case 'paragraph_open': return this.paragraph(inside[0]!, room);
      case 'math_block': {
        const latex = this.formula(token.content, true);
        if (room === 'quote') return [schema.node('paragraph', null, [schema.node('math_inline', { latex })])];
        return [schema.node('math_block', { latex, id: this.id(meta?.id), numbered: meta!.numbered })];
      }
      case 'fence': {
        const text = token.content.replace(/\n$/, '');
        const language = token.info.trim().split(/[\s{]/)[0]!.replace(/^\./, '');
        if (/^(math|latex-math)$/.test(language)) return [schema.node('math_block', { latex: this.formula(text.trim(), true), numbered: false })];
        if (room === 'quote') return text ? [schema.node('paragraph', null, [schema.text(text, [schema.mark('code')])])] : [];
        return [schema.node('code_block', { language }, text ? [schema.text(text)] : [])];
      }
      case 'blockquote_open': {
        const content = this.row(inside, 'quote');
        return room === 'quote' ? content : content.length ? [schema.node('quote', null, content)] : [];
      }
      case 'bullet_list_open': case 'ordered_list_open': {
        const items: Node[] = [];
        for (let i = 0; i < inside.length; ) {
          const end = closing(inside, i);
          const content = this.row(inside.slice(i + 1, end), room === 'quote' ? 'quote' : 'list');
          if (room === 'quote') items.push(...content.map((node, k) => (k ? node : node.copy(node.content.addToStart(schema.text('• '))))));
          else items.push(schema.node('list_item', null, content[0]?.type.name === 'paragraph' ? content : [schema.node('paragraph'), ...content]));
          i = end + 1;
        }
        if (room === 'quote') return items;
        const start = Number(token.attrGet('start') ?? 1);
        return [token.type === 'bullet_list_open' ? schema.node('bullet_list', null, items) : schema.node('ordered_list', { start: start >= 0 && start <= 1e6 ? start : 1 }, items)];
      }
      // A line of dashes separates sections, and AI assistants like to use it. In a typeset text it means nothing.
      default: return [];
    }
  }

  private paragraph(content: Token, room: Room): Node[] {
    const text = content.content.trim();
    if (room === 'page') {
      if (/^\\(newpage|pagebreak|clearpage)(\{\})?$/.test(text)) return [schema.node('page_break')];
      if (/^(\[\[?toc\]?\]|\\tableofcontents)$/i.test(text)) return [schema.node('toc')];
      if (/^(\[references\]|\\printbibliography)$/i.test(text)) return [schema.node('bibliography')];
    }
    if (/^<!--[^]*-->$/.test(text)) return [];
    const children = content.children ?? [];
    const pictures = children.filter((token) => token.type === 'image');
    const words = children.filter((token) => token.type !== 'image');
    const figures = pictures.map((token) => this.figure(token, token.meta as Attributes | null));
    const own = figures.length === 1 && children[0]?.type === 'image' ? this.caption({ ...content, content: words.map((token) => token.markup + token.content).join('').trim(), children: words } as Token, FIGURE_CAPTION) : null;
    const line = own ? [] : this.inline(words);
    if (own) figures[0] = withCaption(figures[0]!, own);
    const isEmpty = line.every((node) => node.isText && !node.text!.trim());
    if (room === 'page') return [...(isEmpty ? [] : [schema.node('paragraph', null, line)]), ...figures];
    this.after.push(...figures);
    return isEmpty && figures.length ? [] : [schema.node('paragraph', null, line)];
  }

  private figure(token: Token, meta: Attributes | null): Node {
    const source = String(token.attrGet('src') ?? '');
    const caption = this.inline(token.children ?? []);
    const isPicture = /[/.:]/.test(source) && !/^(path|url|link)?\/?(to\/)?(placeholder|image|picture)?$/i.test(source);
    const asset = isPicture ? `picture-${this.pictures.size + 1}` : '';
    if (isPicture) this.pictures.set(asset, safeDecode(source));
    else this.note(t('A picture is still to be added: {caption}', { caption: caption.map((node) => node.text ?? '').join('').trim() || t('without a caption') }));
    return schema.node('figure', { id: this.id(meta?.id), asset, alt: String(token.attrGet('title') ?? ''), width: Math.min(100, Math.max(5, meta?.width ?? 70)) }, [schema.node('caption', null, withoutLabel(caption))]);
  }

  private table(tokens: Token[]): Node {
    const rows: Node[] = [];
    for (let i = 0; i < tokens.length; i++) {
      if (tokens[i]!.type !== 'tr_open') continue;
      const end = closing(tokens, i);
      const cells: Node[] = [];
      for (let k = i + 1; k < end; k += 3) {
        const cell = tokens[k]!;
        const align = /text-align:(center|right)/.exec(String(cell.attrGet('style') ?? ''))?.[1] ?? 'left';
        cells.push(schema.node(cell.type === 'th_open' ? 'table_header' : 'table_cell', { align }, [schema.node('paragraph', null, this.inline(tokens[k + 1]!.children ?? []))]));
      }
      rows.push(schema.node('table_row', null, cells));
      i = end;
    }
    // A header without any words is only there because Markdown asks for one.
    if (rows.length > 1 && !rows[0]!.textContent && rows[0]!.children.every((cell) => !cell.firstChild!.childCount)) rows.shift();
    return schema.node('table', null, rows);
  }

  private inline(tokens: readonly Token[], inNote = false): Node[] {
    const out: Node[] = [];
    let marks: readonly Mark[] = [];
    let previous = '';
    const add = (name: string, attrs?: object) => void (marks = schema.mark(name, attrs as Record<string, unknown>).addToSet(marks));
    const drop = (name: string) => void (marks = marks.filter((mark) => mark.type.name !== name));
    const text = (value: string, more: readonly Mark[] = marks) => {
      if (!value) return;
      previous = value.slice(-1);
      out.push(schema.text(value, more));
    };
    const atom = (node: Node) => {
      previous = 'x';
      out.push(node.mark(marks));
    };
    for (const token of tokens) {
      switch (token.type) {
        case 'text': text(this.typography(token.content, previous)); break;
        case 'text_special': text(token.content); break;
        case 'code_inline': text(token.content, schema.mark('code').addToSet(marks)); break;
        case 'strong_open': add('bold'); break;
        case 'strong_close': drop('bold'); break;
        case 'em_open': add('italic'); break;
        case 'em_close': drop('italic'); break;
        case 'mark_open': add((token.meta as { name: string }).name); break;
        case 'mark_close': drop((token.meta as { name: string }).name); break;
        case 'link_open': if (isSafeLink(token.attrGet('href'))) add('link', { href: token.attrGet('href') }); break;
        case 'link_close': drop('link'); break;
        case 'softbreak': text(' '); break;
        case 'hardbreak': atom(schema.node('hard_break')); previous = ''; break;
        case 'math_inline': if (token.content) atom(schema.node('math_inline', { latex: this.formula(token.content, false) })); break;
        case 'reference': {
          const before = out.at(-1)?.text ?? '';
          const { bracketed } = token.meta as { bracketed: boolean };
          if (!this.known.has(token.content) && (this.sources.has(token.content) || (bracketed && !KINDS.test(token.content)))) {
            this.cited.add(token.content);
            const { page = '', named = false } = token.meta as { page?: string; named?: boolean };
            atom(schema.node('citation', { key: token.content, page, named: named || !bracketed }));
          } else if (!this.known.has(token.content) && !KINDS.test(token.content)) {
            text(token.markup);
          }
          else atom(schema.node('cross_ref', { target: token.content, form: (token.meta as { number: boolean }).number || KIND_WORDS.test(before.slice(-20)) ? 'number' : 'full' }));
          break;
        }
        case 'footnote_ref': {
          const entry = this.env.footnotes?.list?.[(token.meta as { id: number }).id];
          const written = entry?.label === undefined ? undefined : this.notesByLabel.get(entry.label);
          if (entry?.label !== undefined) this.used.add(entry.label);
          const content = written ? this.noteText(written) : this.inline(entry?.tokens ?? [], true);
          if (inNote) out.push(schema.text(' ('), ...content, schema.text(')'));
          else atom(schema.node('footnote', null, content));
          break;
        }
        case 'image': text(token.content); break;
        case 'html_inline': {
          const tag = /^<(\/?)([a-z]+)([^>]*)>$/i.exec(token.content);
          const name = tag && (/small-caps/.test(tag[3]!) ? 'smallcaps' : HTML_MARKS[tag[2]!.toLowerCase()] ?? (tag[2]!.toLowerCase() === 'span' && tag[1] ? 'smallcaps' : undefined));
          if (/^<br\s*\/?>$/i.test(token.content)) { atom(schema.node('hard_break')); previous = ''; } else if (name) (tag![1] ? drop : add)(name);
          else if (!token.content.startsWith('<!--')) text(token.content);
          break;
        }
        default: break;
      }
    }
    return trimmed(out);
  }

  private noteText(tokens: Token[]): Node[] {
    const lines = tokens.flatMap((token) => (token.type === 'inline' ? [this.inline(token.children ?? [], true)] : token.type === 'math_block' ? [[schema.node('math_inline', { latex: this.formula(token.content, false) })]] : token.type === 'fence' ? [[schema.text(token.content.trim() || ' ', [schema.mark('code')])]] : []));
    return lines.flatMap((line, i) => (i ? [schema.node('hard_break'), ...line] : line));
  }

  /** Quotation marks, dashes and dots as they are printed. */
  private typography(typed: string, before: string): string {
    const { quotes, single } = termsFor(this.language);
    const text = typed.replace(/(^|[^-])---(?!-)/g, '$1—').replace(/(^|[^-])--(?!-)/g, '$1–').replace(/\.\.\./g, '…');
    return text.replace(/["']/g, (sign, at: number) => {
      const last = at ? text[at - 1]! : before;
        const opens = last === '' || /[\s([{–—/„“«‚‘‹\u00a0]/.test(last);
        if (sign === '"') return quotes[opens ? 0 : 1];
        // An apostrophe at the start of a word can't be told from a quotation mark unless a second one follows.
        return opens && /'/.test(text.slice(at + 1)) ? single[0] : !opens && /'/.test(text.slice(0, at)) && !/\w/.test(text[at + 1] ?? '') ? single[1] : '’';
      });
  }

  /** Called at the end: what was written but leads nowhere. */
  check(nodes: readonly Node[]): void {
    for (const label of this.notesByLabel.keys()) if (!this.used.has(label)) this.note(t('The footnote “{name}” isn’t used in the text and was left out.', { name: label }));
    for (const [label, tokens] of this.twice) this.note(t('The footnote “{name}” is written twice. The second one was left out: {text}', { name: label, text: this.noteText(tokens).map((node) => node.text ?? '').join('') }));
    for (const { href, title } of Object.values(this.env.references ?? {})) if (!this.addresses.has(href)) this.note(t('This address isn’t used in the text and was left out: {address}', { address: [href, title].filter(Boolean).join(' ') }));
    const present = new Set<string>();
    const targets = new Set<string>();
    for (const top of nodes) {
      const visit = (node: Node) => {
        if (node.attrs.id) present.add(String(node.attrs.id));
        if (node.type.name === 'cross_ref') targets.add(String(node.attrs.target));
      };
      visit(top);
      top.descendants(visit);
    }
    const missing = [...targets].filter((target) => !present.has(target));
    for (const key of this.cited) if (!this.sources.has(key)) this.note(t('“{key}” is cited, but isn’t among the sources.', { key }));
    for (const name of missing) this.note(t('Something refers to “{name}”, but nothing has that name.', { name }));
  }
}

const safeDecode = (address: string) => {
  try {
    return decodeURIComponent(address);
  } catch {
    return address;
  }
};

/** Where the block that starts at a position ends. */
function closing(tokens: readonly Token[], start: number): number {
  let depth = 0;
  for (let i = start; i < tokens.length; i++) {
    depth += tokens[i]!.nesting;
    if (depth <= 0) return i;
  }
  return tokens.length - 1;
}

/** "Figure 1: " typed in front of a caption would stand beside the number that the document gives. */
const LABEL = /^\s*(?:Figure|Fig\.|Abbildung|Abb\.|Table|Tableau|Tab\.|Tabelle)\s*\d+(?:\.\d+)*\s*[:.)–—-]\s*(?=\S)/i;
function withoutLabel(caption: Node[]): Node[] {
  const end = caption.findIndex((node) => !node.isText);
  let length = LABEL.exec(caption.slice(0, end < 0 ? undefined : end).map((node) => node.text).join(''))?.[0].length ?? 0;
  return caption.flatMap((node) => {
    const cut = Math.min(length, node.isText ? node.text!.length : 0);
    length -= cut;
    return cut === 0 ? [node] : cut < node.text!.length ? [node.cut(cut)] : [];
  });
}

const tableFigure = (id: string | null, caption: Node[], table: Node) => schema.node('table_figure', { id }, [schema.node('caption', null, withoutLabel(caption)), table]);

const withCaption = (figure: Node, caption: Node[]) => {
  const words = figure.firstChild!.textContent;
  return figure.type.create({ ...figure.attrs, alt: figure.attrs.alt || (sameWords(caption, figure.firstChild!.children) ? '' : words) }, schema.node('caption', null, withoutLabel(caption)));
};
const isMarked = (source: string) => /^[*_]/.test(source.trim());
const sameWords = (a: readonly Node[], b: readonly Node[]) => {
  const words = (nodes: readonly Node[]) => nodes.map((node) => node.text ?? String(node.attrs.latex ?? '')).join('').replace(/[\s.]+/g, ' ').trim();
  return words(a) === words(b);
};

/** Without spaces and line breaks at either end. */
function trimmed(nodes: Node[]): Node[] {
  const list = [...nodes];
  const isBlank = (node?: Node) => node?.type.name === 'hard_break' || (node?.isText && !node.text!.trim());
  while (isBlank(list[0])) list.shift();
  while (isBlank(list.at(-1))) list.pop();
  return list;
}

/** The document in an answer that may have words around it, or be in a code block as a whole. */
function findDocument(text: string): string {
  const lines = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').split('\n');
  const start = lines.findIndex((line, i) => line.trim() === '---' && /^\s*modulo\s*:/i.test(lines[i + 1] ?? ''));
  const from = start >= 0 ? start : lines.findIndex((line) => line.trim());
  const fence = /^\s*(`{3,}|~{3,})/.exec(lines[start >= 0 ? start - 1 : from] ?? '')?.[1];
  const isWhole = start >= 0 || /^\s*(`{3,}|~{3,})\s*(markdown|md|modulo|text|txt)\s*$/i.test(lines[from] ?? '');
  if (!fence || !isWhole) return lines.slice(Math.max(from, 0)).join('\n');
  const first = start >= 0 ? start : from + 1;
  const last = lines.findLastIndex((line) => line.trim() === fence);
  // A few words after the block belong to the answer. More than that is the document, and the block a part of it.
  if (start < 0 && lines.slice(last + 1).join(' ').trim().length > 300) return lines.slice(from).join('\n');
  return lines.slice(first, last > first ? last : undefined).join('\n');
}

/** Stands for a bar in a formula while the rows of a table are taken apart. */
const BAR = '\ue000';
const IN_ROW = new RegExp(`(?<!\`)(\`+)(?!\`)[^\\n]+?(?<!\`)\\1(?!\`)|${DOLLARS}|\\\\\\([^]+?\\\\\\)|\\\\[^]`, 'g');
/** A bar inside a formula or code does not end a cell. */
function withoutInnerBars(line: string): string {
  return line.replace(IN_ROW, (part) => {
    if (part.startsWith('`')) return part.replace(/(?<!\\)\|/g, '\\|');
    if (!/^(\$|\\\()/.test(part)) return part;
    // Two bars with a backslash are a norm. A single one is a plain bar, written as Markdown asks for.
    const isNorm = (part.replace(/\\\\/g, '').match(/\\\|/g)?.length ?? 0) % 2 === 0;
    return part.replace(/\\\\|\\?\|/g, (bar) => (bar === '\\\\' ? bar : bar.startsWith('\\') && isNorm ? `\\${BAR}` : BAR));
  });
}

/** The cells of a row, which ends with a bar or not. */
const cellsOf = (line: string) => line.trim().replace(/^\|/, '').replace(/(?<!\\)\|$/, '').split(/(?<!\\)\|/);

/** Small repairs that are easier to make in the text than in what was read from it. */
function prepared(text: string, note: (text: string) => void): string {
  let fence: string | null = null;
  let columns = 0;
  /** How far the lines inside an item of a numbered list are moved, as they need three spaces. */
  let shift: number | null = null;
  let item = 0;
  const out: string[] = [];
  for (const source of text.split('\n')) {
    let line = source;
    const mark = /^\s*(`{3,}|~{3,})/.exec(line)?.[1];
    if (!fence) {
      const number = /^(\d+[.)]\s+)\S/.exec(line);
      const depth = line.length - line.trimStart().length;
      if (number) [item, shift] = [number[1]!.length, null];
      else if (line.trim() && !depth) item = 0;
      else if (item && line.trim()) line = ' '.repeat((shift ??= /^\s+([-*+]|\d+[.)])\s/.test(line) ? Math.max(0, item - depth) : 0)) + line;
    }
    if (mark && (!fence || (mark.startsWith(fence) && line.trim() === mark))) fence = fence ? null : mark;
    else if (!fence) {
      // The line below a table would become another row of it.
      if (out.at(-1)?.trim().startsWith('|') && !line.includes('|') && line.trim()) out.push('');
      // The address of a link looks like this too.
      line = line.replace(/^(\s{0,3})(?=\[-?@[^\]]*\]:)/, '$1<!-- -->');
      if (line.trim().startsWith('|')) {
        line = withoutInnerBars(line);
        const cells = cellsOf(line);
        if (/^[\s|:-]+$/.test(line) && line.includes('-') && out.at(-1)?.trim().startsWith('|') && !columns) columns = cellsOf(out.at(-1)!).length;
        else if (columns && cells.length > columns) {
          const extra = cells.slice(columns);
          const kept = cells.slice(0, columns);
          if (extra.some((cell) => cell.trim())) {
            kept[columns - 1] += `\\|${extra.join('\\|')}`;
            note(t('A row of a table has more cells than the first one. The rest is in its last cell: {text}', { text: kept[columns - 1]!.replaceAll('\\|', '|').trim() }));
          }
          line = `|${kept.join('|')}|`;
        }
        out.push(line);
        continue;
      }
    }
    columns = 0;
    out.push(line);
  }
  return out.join('\n');
}

const HEADER = ['modulo', 'title', 'subtitle', 'authors', 'author', 'affiliation', 'affiliations', 'institution', 'abstract', 'lang'];
const SETTINGS = ['template', 'font', 'language', 'paper', 'citationStyle', 'margins', 'fontSize', 'lineSpacing', 'columns', 'lineNumbers', 'titlePage', 'justify', 'paragraphs', 'numberHeadings', 'runningHeader', 'pageNumbers'];
const KNOWN = new Set([...HEADER, ...SETTINGS].map((name) => name.toLowerCase()));

function settingsFrom(header: ReadonlyMap<string, string>, note: (text: string) => void): DocumentSettings {
  const given = (name: string) => header.get(name.toLowerCase())?.trim() ?? '';
  const match = (options: object, value: string) => {
    const wanted = value.toLowerCase().replace(/[\s_]/g, '-');
    return Object.keys(options).find((key) => key.toLowerCase() === wanted) ?? (wanted ? Object.keys(options).find((key) => key.toLowerCase().startsWith(wanted.slice(0, 2))) : undefined);
  };
  const exact = (options: Record<string, { name: string } | string>, value: string) =>
    Object.entries(options).find(([key, option]) => [key, typeof option === 'string' ? option : option.name].some((name) => name.toLowerCase() === value.toLowerCase()))?.[0];
  const format = exact(FORMATS, given('template')) as Format | undefined;
  const settings: Record<string, unknown> = { ...DEFAULT_SETTINGS, ...FORMATS[format ?? 'paper'].settings };
  const flag = (value: string) => (/^(true|yes|on)$/i.test(value) ? true : /^(false|no|off)$/i.test(value) ? false : undefined);
  const values: Record<string, unknown> = {
    font: exact(FONTS, given('font')),
    language: match(LANGUAGES, given('language') || given('lang')),
    paper: /letter/i.test(given('paper')) ? 'us-letter' : /a4/i.test(given('paper')) ? 'a4' : undefined,
    citationStyle: /author|year|apa|harvard/i.test(given('citationStyle')) ? 'author-year' : /num|ieee|vancouver/i.test(given('citationStyle')) ? 'numeric' : undefined,
    margins: given('margins').toLowerCase() || undefined,
    paragraphs: given('paragraphs').toLowerCase() || undefined,
    fontSize: Number.parseFloat(given('fontSize')) || undefined,
    lineSpacing: Number.parseFloat(given('lineSpacing')) || undefined,
    columns: { '1': 1, '2': 2 }[given('columns')],
    lineNumbers: flag(given('lineNumbers')), titlePage: flag(given('titlePage')), justify: flag(given('justify')),
    numberHeadings: flag(given('numberHeadings')), runningHeader: flag(given('runningHeader')), pageNumbers: flag(given('pageNumbers')),
  };
  for (const [key, value] of Object.entries(values)) if (value !== undefined) settings[key] = value;
  const result = normalizeSettings(settings);
  for (const name of SETTINGS) {
    const value = given(name);
    const isUsed = name === 'template' ? format : values[name] !== undefined && result[name as keyof DocumentSettings] === values[name];
    if (value && !isUsed) note(t('“{value}” isn’t a possible value of “{name}”. The usual one is used.', { value, name }));
  }
  return result;
}

const headingNumber = /^\s*(?:(\d+(?:\.\d+)*)[.)]?|([IVX]+)\.)\s+(?=\S)/;
const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII', 'XIII', 'XIV', 'XV'];
/**
 * Numbers typed in front of headings would stand beside the ones the document gives them. They are only taken away if
 * they count: 1, 1.1, 1.2, 2. In "1914 Outbreak" and "5 Tips" they belong to the words.
 */
function withoutNumbers(nodes: Node[]): Node[] {
  const headings = nodes.filter((node) => node.type.name === 'heading');
  const numbers = headings.flatMap((node) => {
    const match = headingNumber.exec(node.firstChild?.text ?? '');
    return match ? [match[1] ? match[1].split('.').map(Number) : [ROMAN.indexOf(match[2]!) + 1]] : [];
  });
  let last: number[] = [];
  const counts = numbers.every((number) => {
    const before = last;
    last = number;
    if (!before.length) return number.length === 1 && number[0]! <= 1;
    if (number.length === before.length + 1) return number.at(-1)! <= 1 && before.every((part, i) => part === number[i]);
    return number.length <= before.length && number.every((part, i) => part === before[i]! + (i === number.length - 1 ? 1 : 0));
  });
  if (numbers.length < 2 || !counts) return nodes;
  return nodes.map((node) => {
    const length = node.type.name === 'heading' ? (headingNumber.exec(node.firstChild?.text ?? '')?.[0].length ?? 0) : 0;
    return length ? node.cut(length) : node;
  });
}

/** "isPart" is for something pasted into a document, which has a title and a list of sources of its own. */
export function readText(source: string, { isPart = false } = {}): ImportedText {
  const { values: header, names, body } = readHeader(findDocument(source), KNOWN);
  const problems: string[] = [];
  const settings = settingsFrom(header, (problem) => problems.push(problem));
  const reader = new Reader(settings.language);
  const note = (problem: string) => reader.note(problem);
  for (const [name, value] of header) if (!KNOWN.has(name) && value) note(t('“{name}” in the header has no place in the document and was left out: {value}', { name: names.get(name)!, value: value.replace(/\s+/g, ' ') }));
  problems.forEach(note);
  let blocks = reader.blocks(prepared(body, note));
  const front: Node[] = [];
  const isHeading = (node: Node | undefined, level: number) => node?.type.name === 'heading' && node.attrs.level === level;

  // Ordinary Markdown has its title in the only large heading. One with a name is a section.
  if (!isPart && !header.has('title') && isHeading(blocks[0], 1) && !blocks[0]!.attrs.id && !blocks.slice(1).some((node) => isHeading(node, 1))) {
    front.push(schema.node('title', null, blocks[0]!.content));
    blocks = blocks.slice(1).map((node) => (node.type.name === 'heading' ? schema.node('heading', { ...node.attrs, level: Math.max(1, Number(node.attrs.level) - 1) }, node.content) : node));
  } else if (header.get('title')) {
    const title = schema.node('title', null, reader.line(header.get('title')!));
    front.push(title);
    // The title once more, as the first heading.
    if (isHeading(blocks[0], 1) && !blocks[0]!.attrs.id && sameWords(blocks[0]!.children, title.children)) blocks = blocks.slice(1);
  }
  for (const [name, ...others] of [['subtitle'], ['authors', 'author'], ['affiliation', 'affiliations', 'institution']] as const) {
    const value = [name, ...others].map((key) => header.get(key)).find(Boolean);
    if (value) front.push(schema.node(name, null, reader.line(value)));
  }
  const onlyText = (nodes: Node[]) => nodes.filter((node) => node.type.name === 'paragraph' && node.childCount);
  if (header.get('abstract')) {
    const read = reader.blocks(prepared(header.get('abstract')!, note), 'quote');
    front.push(...abstract(onlyText(read)));
    // Pictures and tables can't be in an abstract.
    blocks = [...read.filter((node) => node.type.name !== 'paragraph'), ...blocks];
  } else if (blocks[0]?.type.name === 'heading' && !reader.sections.has(blocks[0]) && ABSTRACT.has(blocks[0].textContent.trim().toLowerCase())) {
    const end = blocks.findIndex((node, i) => i > 0 && node.type.name !== 'paragraph');
    const text = blocks.slice(1, end < 0 ? undefined : end);
    front.push(...abstract(onlyText(text)));
    blocks = end < 0 ? [] : blocks.slice(end);
  }

  // There is one list of sources, and a document that something is pasted into has its own.
  const list = blocks.findIndex((node) => node.type.name === 'bibliography');
  blocks = blocks.filter((node, i) => node.type.name !== 'bibliography' || (!isPart && i === list));
  if (!isPart && list < 0 && (reader.bibliography || reader.cites)) {
    // The list of sources is made by the document. A heading for it would stand there twice.
    const at = blocks.findLastIndex((node) => node.type.name === 'heading' && !reader.sections.has(node) && node.childCount > 0 && SOURCES.has(node.textContent.trim().toLowerCase().replace(/^[\d.]+\s+/, '')));
    if (at >= 0 && (at === blocks.length - 1 || blocks[at + 1]!.type.name === 'heading')) blocks = blocks.map((node, i) => (i === at ? schema.node('bibliography') : node));
    else blocks = [...blocks, schema.node('bibliography')];
  }
  blocks = settings.numberHeadings ? withoutNumbers(blocks) : blocks;
  reader.check([...front, ...blocks]);
  const doc = schema.node('doc', null, [...front, ...(blocks.length ? blocks : [schema.node('paragraph')])]);
  doc.check();
  return { document: { body: doc, settings, bibliography: reader.bibliography }, pictures: reader.pictures, notes: reader.notes };
}

const abstract = (text: Node[]) => (text.length ? [schema.node('abstract', null, text)] : []);
