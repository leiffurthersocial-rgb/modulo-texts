import type { Mark, Node } from 'prosemirror-model';
import { citationsOf } from '../../citations/citations';
import type { Segment } from '../../citations/format';
import { computeNumbering, referenceText } from '../../numbering/numbering';
import { termsFor } from '../../numbering/terms';
import { plainText, textParts, type ModuloDocument } from '../../schema/document';
import { layoutFor } from '../../template/layout';
import type { FormulaSource, TypesetRequest } from './engine';
import { formulaText, toTypstFormula } from './formula';

export interface ExportAsset {
  id: string;
  bytes: Uint8Array;
  type: string;
  /** Size in pixels. */
  width: number;
  height: number;
}

export interface ExportWarning {
  kind: 'missing-image' | 'missing-reference' | 'reference-without-number' | 'missing-source' | 'no-bibliography' | 'formula';
  /** What a person would recognise the place by. */
  detail: string;
}

const EXTENSIONS: Record<string, string> = {
  'image/png': 'png', 'image/jpeg': 'jpg', 'image/gif': 'gif', 'image/svg+xml': 'svg', 'image/webp': 'webp',
};

/** A Typst string. All text goes through this, so nothing a person writes is ever read as markup. */
function str(text: string): string {
  const clean = text.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').toWellFormed();
  return `"${clean.replace(/[\\"]/g, '\\$&').replace(/\n/g, '\\n').replace(/\r/g, '').replace(/\t/g, '\\t')}"`;
}

/** Code with spaces up to the next stop, every four letters, in place of tabs. */
const withSpaces = (code: string) => code.split('\n').map((line) => line.split('\t').reduce((out, part) => out + ' '.repeat(4 - (out.length % 4)) + part)).join('\n');
/** The parts of a word that must stay whole. The same lengths as in "breakable" in template.typ. */
const unbroken = (word: string): string[] =>
  word.length <= 24 ? [word].filter(Boolean) : (word.match(/[^/\\.,;:_?&=%+@#-]*[/\\.,;:_?&=%+@#-]?/g) ?? []).filter(Boolean).map((part) => (part.length <= 24 || (part.length <= 40 && /^\p{L}+$/u.test(part)) ? part : part.slice(0, 12)));

/** "m/s" stays on one line. "kinetic/potential" may be divided. */
const UNIT = /(?<![\p{L}/])(\p{L}{1,3})\/(?=\p{L}{1,3}(?![\p{L}/]))/gu;
/** Text in a paragraph. Typst would turn a tab into a plain space. */
const words = (text: string) => text.replace(UNIT, '$1/\u2060').split(/([\t√])/).map((part) => (part === '\t' ? '#h(2em)' : part === '√' ? '#root-sign' : part ? `#${str(part)}` : '')).join('');

const WRAP: Record<string, (content: string, mark: Mark) => string> = {
  link: (content, mark) => `#link(${str(String(mark.attrs.href))})[${content}]`,
  bold: (content) => `#strong[${content}]`,
  italic: (content) => `#emph[${content}]`,
  underline: (content) => `#underline[${content}]`,
  smallcaps: (content) => `#smallcaps[${content}]`,
  superscript: (content) => `#super[${content}]`,
  subscript: (content) => `#sub[${content}]`,
};

/** Turns a document into Typst source and everything needed to compile it. */
export function toTypst(
  document: ModuloDocument,
  assets: ReadonlyMap<string, ExportAsset>,
): TypesetRequest & { warnings: ExportWarning[] } {
  const warnings: ExportWarning[] = [];
  const { body, settings } = document;
  const citations = citationsOf(document);
  const listed = body.children.find((node) => node.type.name === 'bibliography');
  const sourceIds = new Map(listed ? citations.sources.map(({ key }, i) => [key, `source ${i}`]) : []);
  for (const key of citations.missing) warnings.push({ kind: 'missing-source', detail: key });
  if (citations.sources.length && !listed) warnings.push({ kind: 'no-bibliography', detail: '' });
  const layout = layoutFor(settings);
  const terms = termsFor(settings.language);
  const numbering = computeNumbering(body, settings);
  const numberAt = new Map(numbering.ordered.map((label) => [label.pos, label]));
  const formulas = new Map<string, number>();
  const sources: FormulaSource[] = [];
  const files = new Map<string, Uint8Array>();

  /** Formulas are kept apart from the document, so that one which fails can be found and replaced. */
  function formula(latex: string, display: boolean, number?: string): string {
    const numbered = number ? `[${words(`(${number})`)}]` : 'none';
    const made = toTypstFormula(latex, display);
    if ('error' in made) {
      warnings.push({ kind: 'formula', detail: latex });
      return display ? `#display-source(${str(latex)}, ${numbered})` : `#inline-source(${str(latex)})`;
    }
    const key = (display ? 'd' : 'i') + latex;
    if (!formulas.has(key)) {
      formulas.set(key, sources.length);
      sources.push({ latex, source: made.source, display });
    }
    // An equation's own number comes first, as references use it. \\tag is for equations without one.
    return display ? `#display-math(${formulas.get(key)}, ${number || made.tag === null ? numbered : `from-math(${str(made.tag)})`})` : `#inline-math(${formulas.get(key)})`;
  }
  /** Collects the notes of a title that goes across both columns. */
  let frontNotes: string[] | null = null;
  const linkTo = (id: string | undefined, content: string) => (id ? `#link(label(${str(id)}))[${content}]` : content);
  const segment = ({ text, italic, math, href }: Segment) => {
    const content = math ? formula(text, false) : italic ? `#emph[${words(text)}]` : words(text);
    return href ? `#link(${str(href)})[${content}]` : content;
  };
  const label = (node: Node) => (node.attrs.id ? `#label(${str(String(node.attrs.id))})` : '');

  function inlineNode(node: Node): string {
    switch (node.type.name) {
      case 'text':
        return node.marks.some((mark) => mark.type.name === 'code') ? `#raw(${str(node.text!)})` : words(node.text!);
      case 'hard_break':
        return '#linebreak()';
      case 'math_inline':
        return String(node.attrs.latex).trim() ? formula(String(node.attrs.latex), false) : '';
      case 'footnote':
        return frontNotes && frontNotes.push(inline(node)) ? `#note-mark(${frontNotes.length})` : `#note[${inline(node)}]`;
      case 'citation':
        return linkTo(sourceIds.get(String(node.attrs.key)), words(citations.byNode.get(node)!));
      case 'cross_ref': {
        const target = String(node.attrs.target);
        const found = numbering.labels.get(target);
        const text = referenceText(found, node.attrs.form as 'full' | 'number', settings.language);
        if (text !== null) return `#link(label(${str(target)}))[#${str(text)}]`;
        warnings.push({ kind: found ? 'reference-without-number' : 'missing-reference', detail: found?.text ?? target });
        return '#strong("??")';
      }
      default:
        throw new Error(`Cannot export "${node.type.name}"`);
    }
  }

  /** Neighbours that share a mark are wrapped together, so a link stays one link. */
  function marked(nodes: readonly Node[], depth: number): string {
    let out = '';
    for (let i = 0; i < nodes.length; ) {
      const outer = (node: Node | undefined) => node?.marks.filter((mark) => mark.type.name !== 'code')[depth];
      const mark = outer(nodes[i]);
      let end = i + 1;
      // Two notes in a row need a comma, or ³ and ⁴ would read as thirty-four.
      if (isNote(nodes[i]) && isNote(nodes[i - 1])) out += '#note-comma';
      if (!mark) out += inlineNode(nodes[i]!);
      else {
        while (end < nodes.length && outer(nodes[end])?.eq(mark)) end++;
        out += WRAP[mark.type.name]!(marked(nodes.slice(i, end), depth + 1), mark);
      }
      i = end;
    }
    return out;
  }
  const isNote = (node: Node | undefined) => node?.type.name === 'footnote';
  const inline = (node: Node) => marked(node.children, 0);

  /** Paragraphs are separated by blank lines. Empty ones are left out, as the spacing is the template's job. */
  function blocks(node: Node, pos: number): string {
    const parts: string[] = [];
    node.forEach((child, offset) => parts.push(block(child, pos + offset, node.type.name === 'list_item')));
    return parts.filter(Boolean).join('\n\n');
  }

  function list(node: Node, pos: number, nested: boolean, call: string): string {
    const items: string[] = [];
    node.forEach((item, offset) => items.push(`[${blocks(item, pos + offset + 2)}]`));
    return nested ? `#nested(${call}(${items.join(', ')}))` : `#${call}(${items.join(', ')})`;
  }

  /** Whether a figure or table needs the room of both columns. */
  function isWide(node: Node): boolean {
    if (layout.columns === 1) return false;
    // Typst drops footnotes in what goes across both columns.
    let hasNote = false;
    node.descendants((part) => void (hasNote ||= isNote(part)));
    if (hasNote) return false;
    if (node.type.name === 'figure') return Number(node.attrs.width) >= 100;
    const rows = node.child(1).children;
    // Long ones stay in their column, where they can go on over a page break.
    if (rows.length > 20) return false;
    const widest: number[] = [];
    for (const row of rows) row.forEach((cell, _offset, i) => (widest[i] = Math.max(widest[i] ?? 0, Math.min(28, plainText(cell).length))));
    return widest.reduce((sum, width) => sum + width + 3, 0) * layout.fontSizePt * 0.17 > layout.textWidthMm;
  }

  function image(node: Node): string {
    const asset = assets.get(String(node.attrs.asset));
    const extension = asset && EXTENSIONS[asset.type];
    if (!asset || !extension) {
      warnings.push({ kind: 'missing-image', detail: plainText(node.firstChild!) });
      return 'missing-image';
    }
    const path = `/assets/${files.size}.${extension}`;
    const known = [...files].find(([, bytes]) => bytes === asset.bytes)?.[0];
    if (!known) files.set(path, asset.bytes);
    // A tall image is made narrower so that it fits on a page together with its caption.
    const textWidth = isWide(node) ? layout.paper.widthMm - 2 * layout.margin.xMm : layout.textWidthMm;
    const maxHeight = (layout.paper.heightMm - 2 * layout.margin.yMm) * 0.82;
    const widest = asset.height > 0 ? ((maxHeight * asset.width) / asset.height / textWidth) * 100 : 100;
    const width = Math.min(Number(node.attrs.width), widest).toFixed(2);
    const alt = String(node.attrs.alt) || plainText(node.firstChild!);
    return `picture(${str(known ?? path)}, ${width}%, ${alt ? str(alt) : 'none'})`;
  }

  function table(node: Node): string {
    const rows = node.children;
    const columns = rows[0]!.children.reduce((sum, cell) => sum + Number(cell.attrs.colspan), 0);
    const isHeader = (row: Node) => row.childCount > 0 && row.children.every((cell) => cell.type.name === 'table_header');
    const firstRow = rows.findIndex((row) => !isHeader(row));
    // A header cell that reaches into the next row takes that row with it.
    let header = Math.max(firstRow, 0);
    for (let y = 0; y < header; y++) rows[y]!.forEach((cell) => void (header = Math.max(header, Math.min(rows.length, y + Number(cell.attrs.rowspan)))));
    const taken: number[] = Array(columns).fill(0);
    const placed = rows.map((row, y) => {
      let x = 0;
      const cells = row.children.map((node) => {
        const { colspan, rowspan, align } = node.attrs as { colspan: number; rowspan: number; align: string };
        while (taken[x]! > y) x++;
        const at = x;
        for (; x < at + colspan; x++) taken[x] = y + rowspan;
        const content = node.children.map(inline).filter(Boolean).join('#parbreak()');
        const body = node.type.name === 'table_header' ? `strong[${content}]` : `[${content}]`;
        // The longest words decide how narrow a column can get.
        const long = node.children.flatMap((p) => p.textContent.split(/[\s\u00ad-]+/)).flatMap(unbroken).sort((a, b) => b.length - a.length).slice(0, 3).map((word) => `${str(word)},`);
        node.descendants((part) => {
          if (part.type.name !== 'math_inline' || !String(part.attrs.latex).trim() || 'error' in toTypstFormula(String(part.attrs.latex), false)) return;
          long.push(`[${formula(String(part.attrs.latex), false)}],`);
        });
        return `(x: ${at}, colspan: ${colspan}, rowspan: ${rowspan}, align: ${align}, body: ${body}, words: (${long.join('')}))`;
      });
      return `(${cells.map((cell) => `${cell},`).join('')})`;
    });
    // A header is repeated on every page, unless it shares cells with the rows below or has notes, which would be counted again.
    const top = rows.slice(0, header);
    const noteIn = (row: Node) => { let found = false; row.descendants((n) => { found ||= isNote(n); }); return found; };
    const repeat = header > 0 && top.every((row, y) => row.children.every((cell) => y + Number(cell.attrs.rowspan) <= header) && !noteIn(row));
    return `data-table(${columns}, ${header}, ${repeat}, (${placed.map((row) => `${row},`).join('')}))`;
  }

  function block(node: Node, pos: number, inList = false): string {
    switch (node.type.name) {
      case 'paragraph':
        return node.children.some(isNote) ? `#noted[${inline(node)}]` : inline(node);
      case 'title':
      case 'subtitle':
      case 'authors':
      case 'affiliation':
        return node.childCount ? `#doc-${node.type.name}[${inline(node)}]` : '';
      case 'abstract': {
        const content = blocks(node, pos + 1);
        return content ? `#doc-abstract(${str(terms.abstract)})[${content}]` : '';
      }
      case 'heading': {
        const number = numberAt.get(pos)?.number;
        return `#heading-block(${node.attrs.level}, ${number ? str(number) : 'none'}, ${node.childCount > 0})[${inline(node)}]${label(node)}`;
      }
      case 'quote':
        return `#quoted[${blocks(node, pos + 1)}]`;
      case 'code_block':
        return node.childCount
          ? `#code(${node.attrs.language ? str(String(node.attrs.language)) : 'none'}, ${str(withSpaces(node.textContent))})`
          : '';
      case 'bullet_list':
        return list(node, pos, inList, 'list');
      case 'ordered_list':
        return list(node, pos, inList, `enum.with(start: ${node.attrs.start})`);
      case 'math_block': {
        const latex = String(node.attrs.latex);
        const number = numberAt.get(pos)?.number;
        // An empty equation still counts, because the editor shows its number.
        return `${formula(latex.trim() ? latex : '\\;', true, number)}${label(node)}`;
      }
      case 'figure':
      case 'table_figure': {
        const isTable = node.type.name === 'table_figure';
        const content = isTable ? table(node.child(1)) : image(node);
        const number = numberAt.get(pos)!.number;
        const name = isTable ? terms.table : terms.figure;
        return `#captioned(${str(isTable ? 'table' : 'image')}, ${str(name)}, ${str(number)}, [${inline(node.firstChild!)}], ${content}${isWide(node) ? ', wide: true' : ''})${label(node)}`;
      }
      case 'toc':
        return `#contents(${str(terms.contents)})`;
      case 'page_break':
        return '#pagebreak(weak: true)';
      case 'bibliography':
        return citations.sources.length ? `#sources(${str(terms.bibliography)}, (${citations.sources.map(({ key, label, segments }) => `(${label ? str(label) : 'none'}, [${node === listed ? `#metadata(none)#label(${str(sourceIds.get(key)!)})` : ''}${segments.map(segment).join('')}]),`).join('')}))` : '';
      default:
        throw new Error(`Cannot export "${node.type.name}"`);
    }
  }

  const children = body.children;
  const front = (name: string) => children.find((node) => node.type.name === name);
  const readable = (node: Node | undefined) => (node ? textParts(node).map((part) => (part.math ? formulaText(part.text) : part.text)).join('').replace(/\s+/g, ' ').trim() : '');
  const title = readable(front('title'));
  // Without the raised numbers that lead to the affiliations.
  const names = front('authors')?.children.filter((node) => !isNote(node) && !node.marks.some((mark) => mark.type.name === 'superscript')).map((node) => (node.type.name === 'hard_break' ? ', ' : node.textContent)).join('') ?? '';
  const authors = names.replace(/[\u00b9\u00b2\u00b3\u2070-\u2079*†‡]/g, '').split(/\s*[,;]\s*(?:(?:and|und|et)\s+)?|\s+(?:and|und|et|&)\s+/).map((name) => name.replace(/\s+/g, ' ').trim()).filter(Boolean);
  /** The title word by word, so that it can be shortened at the top of the pages. */
  const headerPieces = (node: Node): string[] =>
    node.isText ? (node.text!.match(/\s*\S+\s*/g) ?? [node.text!]).map((word) => marked([node.type.schema.text(word, node.marks)], 0)) : isNote(node) ? [] : node.type.name === 'hard_break' ? [words(' ')] : [marked([node], 0)];
  const [lang, region] = settings.language.split('-');
  const info = [
    `title: ${title ? str(title) : 'none'}`,
    `authors: (${authors.map((name) => `${str(name)},`).join('')})`,
    `lang: ${str(lang!)}`,
    `region: ${region ? str(region) : 'none'}`,
    `header: ${settings.runningHeader && title ? `(${front('title')!.children.flatMap(headerPieces).map((piece) => `[${piece}],`).join('')})` : 'none'}`,
    `numbers: ${settings.pageNumbers}`,
  ].join(', ');

  const isFront = (node: Node) => ['title', 'subtitle', 'authors', 'affiliation', 'abstract'].includes(node.type.name);
  const head: string[] = [];
  const notes: string[] = [];
  const acrossColumns = layout.columns === 2 && !layout.titlePage;
  let abstract = '';
  const parts: string[] = [];
  const isEmpty = (node: Node) => node.type.name === 'paragraph' && node.childCount === 0;
  const last = children.findLastIndex((node) => !isEmpty(node));
  const firstText = children.findIndex((node) => !isFront(node) && !isEmpty(node));
  body.forEach((node, offset, index) => {
    if (node.type.name === 'abstract') return void (abstract = block(node, offset));
    if (isFront(node)) {
      frontNotes = acrossColumns ? notes : null;
      head.push(block(node, offset));
      frontNotes = null;
      return;
    }
    // Empty lines are kept between blocks, as the writer sees them on the page. Before the first and after the last they mean nothing.
    if (isEmpty(node)) parts.push(index > firstText && index < last ? '#blank-line' : '');
    else if (node.type.name === 'page_break' && [index - 1, index + 1].some((i) => children[i]?.type.name === 'page_break')) parts.push('#pagebreak()');
    else {
      const made = block(node, offset);
      const { indent } = node.attrs as { indent?: boolean | null };
      parts.push(typeof indent === 'boolean' && made ? `#first-line(${indent}, [${made}])` : made);
    }
  });

  const heading = head.filter(Boolean).join('\n\n');
  if (heading || abstract) parts.unshift(`#front-matter(${heading ? `[${heading}]` : 'none'}, ${abstract ? `[${abstract}]` : 'none'}${notes.length ? `, notes: (${notes.map((note) => `[${note}],`).join('')})` : ''})`);

  return {
    source: `#import "/template.typ": *\n#show: modulo.with((${info}))\n\n${parts.filter(Boolean).join('\n\n')}\n`,
    formulas: sources,
    layout: JSON.stringify(layout),
    files: [...files].map(([path, bytes]) => ({ path, bytes })),
    warnings,
  };
}
