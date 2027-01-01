import type { Mark, Node } from 'prosemirror-model';
import type { ModuloDocument } from '../schema/document';
import { ABSTRACT, SOURCES } from '../numbering/terms';
import { schema } from '../schema/schema';
import { DEFAULT_SETTINGS, FORMATS, formatOf, type DocumentSettings } from '../schema/settings';

/** Means nothing when it is read, and keeps what stands on either side apart. */
const APART = '<!-- -->';
const PREFIX: Record<string, string> = { heading: 'sec', math_block: 'eq', figure: 'fig', table_figure: 'tab' };
const NAME = /^[\p{L}\p{N}_](?:[\p{L}\p{N}_:.-]*[\p{L}\p{N}_])?$/u;
const KEY = /^[\p{L}\p{N}_](?:[\p{L}\p{N}_:.+/-]*[\p{L}\p{N}_])?$/u;
const LOOKS_NAMED = /^(eq|fig|tab|sec)-/;

/**
 * Gives everything that is referred to a name a person can read, such as "eq-3" in place of random letters. Names that
 * somebody chose stay.
 */
export function withReadableNames(body: Node): Node {
  const names = new Map<string, string>();
  const taken = new Set<string>();
  const targets = new Set<string>();
  body.descendants((node) => {
    if (node.attrs.id) taken.add(String(node.attrs.id));
    if (node.type.name === 'cross_ref') targets.add(String(node.attrs.target));
  });
  const counts = new Map<string, number>();
  const nameFor = (kind: string, id: string) => {
    if (LOOKS_NAMED.test(id) && NAME.test(id)) return id;
    let name: string;
    do {
      counts.set(kind, (counts.get(kind) ?? 0) + 1);
      name = `${kind}-${counts.get(kind)}`;
    } while (taken.has(name));
    taken.add(name);
    return name;
  };
  body.descendants((node) => {
    const id = node.attrs.id as string | null | undefined;
    if (id && !names.has(id)) names.set(id, nameFor(PREFIX[node.type.name]!, id));
  });
  for (const target of targets) if (!names.has(target)) names.set(target, nameFor('sec-missing', target));
  const renamed = (node: Node): Node => {
    if (node.isText) return node;
    const content: Node[] = [];
    node.forEach((child) => void content.push(renamed(child)));
    const attrs = node.attrs.id ? { ...node.attrs, id: names.get(String(node.attrs.id)) } : node.type.name === 'cross_ref' ? { ...node.attrs, target: names.get(String(node.attrs.target)) } : node.attrs;
    return node.type.create(attrs, content, node.marks);
  };
  return renamed(body);
}

/** Everything in a text that would be read as something else. */
function escape(text: string): string {
  return text
    .replace(/[\\`*_[\]<>$|~^"'@]|&(?=#?\w+;)/g, (sign, at: number) =>
      // "\[" can also open a formula. It doesn't when only words follow up to the bracket that closes it.
      sign === '[' && !/^\[[\p{L}\p{N} ,.;:=+–-]+\]/u.test(text.slice(at)) ? '&#91;' : `\\${sign}`)
    .replace(/--+/g, (dashes) => [...dashes].join('\\'))
    .replace(/\.{3,}/g, (dots) => [...dots].join('\\'))
    .replace(/(https?|mailto|ftp):/gi, '$1\\:')
    .replace(/!$/, '\\!');
}
/** Signs that only mean something at the start of a line. */
const atStart = (line: string) => (/^\[.*\]:/.test(line) ? APART : '') + line.replace(/^\\\[/, '&#91;').replace(/^(#|\+|-|=|:)/, '\\$1').replace(/^(\d+)([.)])(?=\s|$)/, '$1\\$2').replace(/^ /, '&#32;');
/** Braces at the end of a line would be read as a name. */
const atEnd = (line: string) => (/\}\s*$|\\label/.test(line) ? line + APART : line.replace(/(?<!\\)#$/, '\\#'));

const isSpace = (char: string) => !char || /\s/.test(char);
const isSign = (char: string) => /[\p{P}\p{S}]/u.test(char);

const codeSpan = (text: string) => (/^\s.*\S.*\s$/.test(text) ? `\` ${text} \`` : `\`${text}\``);

/** Signs that end a cell or a link would do so inside the usual backticks too. */
const code = (text: string) => (/[`|\]]/.test(text) ? `<code>${escape(text)}</code>` : codeSpan(text));

const TAGS: Record<string, [string, string]> = {
  bold: ['<b>', '</b>'], italic: ['<i>', '</i>'], underline: ['<u>', '</u>'], superscript: ['<sup>', '</sup>'], subscript: ['<sub>', '</sub>'],
  smallcaps: ['<span style="font-variant: small-caps">', '</span>'],
};

const DOLLARS = /^(?![\s$])(?:\\[^]|[^\\$])*?(?:[^\s\\]|\\[^])$/;
function formula(source: string, next: string): string {
  let latex = source.trim().replace(/\s*\n\s*/g, ' ');
  // A backslash at the end would take the closing sign with it.
  if (/(^|[^\\])(\\\\)*\\$/.test(latex)) latex += ' {}';
  if (!latex) return '';
  return DOLLARS.test(latex) ? `$${latex}$${/^\d/.test(next) ? APART : ''}` : `\\(${latex}\\)`;
}

interface Place {
  before: string;
  after: string;
  inLink: boolean;
}

/** Several in one pair of brackets, as long as nothing has to be said about one of them. */
function citations(nodes: readonly Node[], next: string): string {
  const isPlain = (node: Node) => !node.attrs.page && !node.attrs.named && KEY.test(String(node.attrs.key));
  const out: string[] = [];
  for (let i = 0; i < nodes.length; ) {
    let end = i + 1;
    const { key, page, named } = nodes[i]!.attrs as { key: string; page: string; named: boolean };
    if (isPlain(nodes[i]!)) {
      while (end < nodes.length && isPlain(nodes[end]!)) end++;
      out.push(`[${nodes.slice(i, end).map((node) => `@${node.attrs.key}`).join('; ')}]`);
    } else {
      const place = page.replace(/[[\]{}\\]/g, '');
      const isSimple = !named && KEY.test(key) && place === page && /^[^@;\n]{1,40}$/.test(page) && page === page.trim();
      out.push(isSimple ? `[@${key}, ${page}]` : `\\cite${named ? 't' : ''}${place ? `[${place}]` : ''}{${key}}`);
    }
    i = end;
  }
  return out.join(APART) + (/^[[({]/.test(next) ? APART : '');
}

class Writer {
  private inTable = false;
  constructor(private readonly pictures: ReadonlyMap<string, string>, private readonly targets: ReadonlySet<string>) {}

  private atom(node: Node, next: string): string {
    switch (node.type.name) {
      case 'hard_break': return '<br>';
      case 'math_inline': {
        const written = formula(String(node.attrs.latex), next);
        // In the row of a table, two bars with a backslash are read as a pair.
        return this.inTable && (written.match(/\\\|/g)?.length ?? 0) % 2 ? written.replace(/\\\|/g, '\\Vert ') : written;
      }
      case 'footnote': return `^[${this.line(node)}]`;
      case 'cross_ref': {
        const target = String(node.attrs.target);
        return node.attrs.form === 'number' ? `[-@${target}]` : `@${target}${/^(?:\\?[:.-])*[\p{L}\p{N}_]/u.test(next) ? APART : ''}`;
      }
      default: throw new Error(`Cannot write "${node.type.name}"`);
    }
  }

  private marked(nodes: readonly Node[], depth: number, place: Place): string {
    let out = '';
    const marksOf = (node: Node | undefined) => node?.marks.filter((mark) => mark.type.name !== 'code') ?? [];
    for (let i = 0; i < nodes.length; ) {
      const node = nodes[i]!;
      const mark = marksOf(node)[depth];
      const before = out.slice(-1) || place.before;
      let end = i + 1;
      let piece: string;
      const nextOf = () => {
        const next = nodes[end];
        return !next ? place.after : next.isText && !marksOf(next)[depth] ? next.text! : '$';
      };
      if (mark) {
        while (end < nodes.length && marksOf(nodes[end])[depth]?.eq(mark)) end++;
        piece = this.wrap(mark, nodes.slice(i, end), depth, { ...place, before, after: nextOf() });
      } else if (node.type.name === 'citation') {
        while (nodes[end]?.type.name === 'citation' && !marksOf(nodes[end])[depth]) end++;
        piece = citations(nodes.slice(i, end), nextOf());
      } else if (node.isText) {
        piece = node.marks.some(({ type }) => type.name === 'code') ? code(node.text!) : escape(node.text!);
        if (this.inTable && !piece.startsWith('`')) piece = piece.replace(/\n/g, ' ');
      } else piece = this.atom(node, nextOf());
      const joins = (/[$*`~^]$/.test(out) && /^[$*`~^]/.test(piece)) || (/[\p{L}\p{N}_.]$/u.test(out) && piece.startsWith('@')) || (/\]$/.test(out) && /^[({[]/.test(piece));
      out += (joins ? APART : '') + piece;
      i = end;
    }
    return out;
  }

  private wrap(mark: Mark, nodes: readonly Node[], depth: number, place: Place): string {
    const name = mark.type.name;
    const sign = { bold: '**', italic: '*' }[name];
    if (name === 'link') return `[${this.marked(nodes, depth + 1, { before: '[', after: ']', inLink: true })}](<${String(mark.attrs.href).replace(/[<>\\\s]/g, encodeURIComponent)}>)`;
    const inner = this.marked(nodes, depth + 1, { ...place, before: sign ? '*' : '>', after: sign ? '*' : '<' });
    if (sign) {
      // Stars only work beside a word, and not next to other stars.
      const [first, last, next] = [inner[0] ?? '', inner.at(-1) ?? '', place.after.startsWith('$') ? '$' : escape(place.after.slice(0, 1))[0] ?? ''];
      const opens = !isSpace(first) && (!isSign(first) || isSpace(place.before) || isSign(place.before));
      const closes = !isSpace(last) && (!isSign(last) || isSpace(next) || isSign(next));
      if (opens && closes && first !== '*' && last !== '*' && place.before !== '*') return sign + inner + sign;
    }
    const isPlain = /^[\p{L}\p{N} ,.’–-]+$/u.test(inner);
    if (isPlain && !place.inLink && (name === 'underline' || name === 'smallcaps')) return `[${inner}]{.${name}}`;
    if (/^[\p{L}\p{N}+−]+$/u.test(inner) && (name === 'superscript' || name === 'subscript') && !/[\^~]/.test(place.before + place.after.slice(0, 1))) {
      const small = name === 'superscript' ? '^' : '~';
      return small + inner + small;
    }
    const [open, close] = TAGS[name]!;
    return open + inner + close;
  }

  line(node: Node): string {
    // Spaces and line breaks at either end are not read.
    const nodes = [...node.children];
    const isBlank = (child?: Node) => child?.type.name === 'hard_break' || (child?.isText && !child.text!.trim());
    while (isBlank(nodes[0])) nodes.shift();
    while (isBlank(nodes.at(-1))) nodes.pop();
    return this.marked(nodes, 0, { before: '', after: '', inLink: false }).trim();
  }

  private paragraph(node: Node): string {
    return atEnd(atStart(this.line(node)));
  }

  private name(node: Node, always = false): string {
    const id = node.attrs.id as string | null;
    return id && (always || this.targets.has(id)) ? ` {#${id}}` : '';
  }

  private table(node: Node): string {
    const grid: string[][] = [];
    this.inTable = true;
    node.forEach((row, _offset, y) => {
      const line = (grid[y] ??= []);
      let x = 0;
      row.forEach((cell) => {
        while (line[x] !== undefined) x++;
        const text = cell.children.map((each) => this.line(each)).join('<br>');
        for (let dy = 0; dy < Number(cell.attrs.rowspan); dy++) {
          for (let dx = 0; dx < Number(cell.attrs.colspan); dx++) (grid[y + dy] ??= [])[x + dx] = dx || dy ? '' : text;
        }
        x += Number(cell.attrs.colspan);
      });
    });
    this.inTable = false;
    const rows = grid.slice(0, node.childCount);
    const columns = Math.max(...rows.map((row) => row.length));
    const hasHeader = node.firstChild!.children.every((cell) => cell.type.name === 'table_header');
    const align = node.lastChild!.children.map((cell) => ({ center: ':---:', right: '---:' })[String(cell.attrs.align)] ?? ':---');
    const print = (row: readonly string[], empty = '') => `| ${Array.from({ length: columns }, (_, i) => row[i] || empty).join(' | ')} |`;
    return [print(hasHeader ? rows[0]! : []), print(align, ':---'), ...rows.slice(hasHeader ? 1 : 0).map((row) => print(row))].join('\n');
  }

  private item(node: Node, sign: string): string {
    const indent = ' '.repeat(sign.length);
    const content = node.children.map((child, i) => (i === 0 && !this.line(child) ? APART : this.block(child))).join('\n\n');
    return content.split('\n').map((line, i) => (i === 0 ? sign + line : line && indent + line)).join('\n');
  }

  blocks(nodes: readonly Node[]): string {
    const out: string[] = [];
    let last: Node | undefined;
    for (const node of nodes) {
      const written = this.block(node);
      if (!written) continue;
      const before = last?.type.name;
      // Two lists in a row would become one, and bold words below a figure its caption.
      if (before === node.type.name && /_list$|^quote$/.test(before)) out.push(APART);
      const isCaption = node.type.name === 'paragraph' && ((before === 'figure' && /^[*_]/.test(written)) || (before === 'table_figure' && !this.line(last!.firstChild!)));
      out.push(isCaption ? APART + written : written);
      last = node;
    }
    return out.join('\n\n');
  }

  private block(node: Node): string {
    switch (node.type.name) {
      case 'paragraph': return this.paragraph(node);
      case 'heading': {
        // One called "Abstract" or "References" would be taken for the real thing.
        const isNamedLike = [ABSTRACT, SOURCES].some((names) => names.has(node.textContent.trim().toLowerCase().replace(/^[\d.]+\s+/, '')));
        const classes = [!node.attrs.numbered && '.unnumbered', isNamedLike && '.section'].filter(Boolean).join(' ');
        const name = !classes ? this.name(node) : this.name(node).replace('}', ` ${classes}}`) || ` {${classes}}`;
        const line = this.line(node);
        return `${'#'.repeat(Number(node.attrs.level))} ${name ? line + name : atEnd(line)}`.trimEnd();
      }
      case 'quote': return node.children.map((child) => `> ${this.paragraph(child)}`.trimEnd()).join('\n>\n');
      case 'code_block': {
        const fence = '`'.repeat(Math.max(2, ...[...node.textContent.matchAll(/`+/g)].map(([run]) => run.length)) + 1);
        const given = String(node.attrs.language).replace(/[\s{`].*$/, '');
        // Without another name for it, such code would be read as the document's sources or as a formula.
        const language = /^(bibtex|biblatex|bib|math|latex-math)$/i.test(given) || (/^(text|txt|latex|tex)?$/i.test(given) && /^\s*@[a-z]+\s*\{/i.test(node.textContent)) ? 'plain' : given;
        return `${fence}${language}\n${node.textContent}\n${fence}`;
      }
      case 'bullet_list': return node.children.map((item) => this.item(item, '- ')).join('\n');
      case 'ordered_list': return node.children.map((item, i) => this.item(item, `${Number(node.attrs.start) + i}. `)).join('\n');
      case 'math_block': {
        const latex = String(node.attrs.latex).replace(/\n\s*\n/g, '\n').trim();
        const [open, close] = latex.includes('$$') ? ['\\[', '\\]'] : ['$$', '$$'];
        return `${open}\n${latex}\n${close}${node.attrs.numbered ? this.name(node, true) : ''}`;
      }
      case 'figure': {
        const { alt, asset, width, id } = node.attrs as { alt: string; asset: string; width: number; id: string | null };
        const title = alt ? ` "${alt.replace(/\s+/g, ' ').replace(/["\\]/g, '\\$&')}"` : '';
        return `![${this.line(node.firstChild!)}](${this.pictures.get(asset) ?? 'placeholder'}${title}){${id && this.targets.has(id) ? `#${id} ` : ''}width=${width}%}`;
      }
      case 'table_figure': {
        const name = this.name(node);
        const caption = this.line(node.firstChild!);
        return `Table: ${name ? caption + name : atEnd(caption)}`.trimEnd() + `\n\n${this.table(node.lastChild!)}`;
      }
      case 'toc': return '[toc]';
      case 'page_break': return '\\newpage';
      case 'bibliography': return '[references]';
      default: throw new Error(`Cannot write "${node.type.name}"`);
    }
  }
}

/** A value of the header, in quotation marks if it would be read as something else without them. */
const value = (text: string) => (/^["'[|>]|^\s|\s$/.test(text) ? `"${text.replace(/["\\]/g, '\\$&')}"` : text);

function header(settings: DocumentSettings): string[] {
  const format = formatOf(settings) ?? settings.template;
  const usual: DocumentSettings = { ...DEFAULT_SETTINGS, ...FORMATS[format].settings };
  const other = (Object.keys(usual) as (keyof DocumentSettings)[]).filter((key) => key !== 'template' && key !== 'language' && settings[key] !== usual[key]);
  return [`template: ${format}`, `language: ${settings.language}`, ...other.map((key) => `${key}: ${String(settings[key])}`)];
}

/**
 * A document as text, in the form that public/modulo-rules.md describes and `readText` reads. It stands beside the
 * exact document in every .modulo file, for people, for other programs and for AI assistants.
 */
export function toText({ body, settings, bibliography }: ModuloDocument, pictures: ReadonlyMap<string, string> = new Map()): string {
  const targets = new Set<string>();
  body.descendants((node) => void (node.type.name === 'cross_ref' && targets.add(String(node.attrs.target))));
  const front: string[] = [];
  const blocks: Node[] = [];
  const isFront = (node: Node) => /^(title|subtitle|authors|affiliation|abstract)$/.test(node.type.name);
  const hasTitle = body.firstChild!.type.name === 'title' && body.firstChild!.childCount > 0;
  body.forEach((node) => {
    // Without a title, a single large heading would be taken for it. One with a name isn't.
    if (!hasTitle && node.type === schema.nodes.heading && blocks.every(isFront) && node.attrs.id) targets.add(String(node.attrs.id));
    blocks.push(node);
  });
  const writer = new Writer(pictures, targets);
  for (const node of blocks.filter(isFront)) {
    if (node.type.name === 'abstract') {
      const text = writer.blocks(node.children);
      if (text) front.push('abstract: |', ...text.split('\n').map((line) => line && `  ${line}`));
    } else {
      const line = writer.line(node);
      if (line) front.push(`${node.type.name}: ${value(line)}`);
    }
  }
  const sources = bibliography.trim();
  const fence = '`'.repeat(Math.max(2, ...[...sources.matchAll(/`+/g)].map(([run]) => run.length)) + 1);
  const text = writer.blocks(blocks.filter((node) => !isFront(node)));
  return [
    ['---', 'modulo: 1', ...front, ...header(settings), '---'].join('\n'),
    text,
    sources && `${fence}bibtex\n${sources}\n${fence}`,
  ].filter(Boolean).join('\n\n') + '\n';
}
