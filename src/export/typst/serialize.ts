import type { Mark, Node } from 'prosemirror-model';
import { computeNumbering, referenceText } from '../../numbering/numbering';
import { termsFor } from '../../numbering/terms';
import { plainText, type ModuloDocument } from '../../schema/document';
import { layoutFor } from '../../template/layout';
import type { TypesetRequest } from './engine';

export interface ExportAsset {
  id: string;
  bytes: Uint8Array;
  type: string;
  /** Size in pixels. */
  width: number;
  height: number;
}

export interface ExportWarning {
  kind: 'missing-image' | 'missing-reference';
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
  { body, settings }: ModuloDocument,
  assets: ReadonlyMap<string, ExportAsset>,
): TypesetRequest & { warnings: ExportWarning[] } {
  const layout = layoutFor(settings);
  const terms = termsFor(settings.language);
  const numbering = computeNumbering(body, settings);
  const numberAt = new Map(numbering.ordered.map((label) => [label.pos, label]));
  const formulas = new Map<string, number>();
  const files = new Map<string, Uint8Array>();
  const warnings: ExportWarning[] = [];

  const formula = (latex: string) => {
    if (!formulas.has(latex)) formulas.set(latex, formulas.size);
    return formulas.get(latex)!;
  };
  const label = (node: Node) => (node.attrs.id ? `#label(${str(String(node.attrs.id))})` : '');

  function inlineNode(node: Node): string {
    switch (node.type.name) {
      case 'text':
        return node.marks.some((mark) => mark.type.name === 'code') ? `#raw(${str(node.text!)})` : `#${str(node.text!)}`;
      case 'hard_break':
        return '#linebreak()';
      case 'math_inline':
        return String(node.attrs.latex).trim() ? `#inline-math(${formula(String(node.attrs.latex))})` : '';
      case 'footnote':
        return `#note[${inline(node)}]`;
      case 'citation':
        return `#${str(`[${node.attrs.key}]`)}`;
      case 'cross_ref': {
        const target = String(node.attrs.target);
        const text = referenceText(numbering.labels.get(target), node.attrs.form as 'full' | 'number', settings.language);
        if (text !== null) return `#link(label(${str(target)}))[#${str(text)}]`;
        warnings.push({ kind: 'missing-reference', detail: target });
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
      if (!mark) out += inlineNode(nodes[i]!);
      else {
        while (end < nodes.length && outer(nodes[end])?.eq(mark)) end++;
        out += WRAP[mark.type.name]!(marked(nodes.slice(i, end), depth + 1), mark);
      }
      i = end;
    }
    return out;
  }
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
    const textWidth = layout.paper.widthMm - 2 * layout.margin.xMm;
    const maxHeight = (layout.paper.heightMm - 2 * layout.margin.yMm) * 0.82;
    const widest = asset.height > 0 ? ((maxHeight * asset.width) / asset.height / textWidth) * 100 : 100;
    const width = Math.min(Number(node.attrs.width), widest).toFixed(2);
    const alt = String(node.attrs.alt) || plainText(node.firstChild!);
    return `image(${str(known ?? path)}, width: ${width}%${alt ? `, alt: ${str(alt)}` : ''})`;
  }

  function table(node: Node): string {
    const rows = node.children;
    const columns = rows[0]!.children.reduce((sum, cell) => sum + Number(cell.attrs.colspan), 0);
    const isHeader = (row: Node) => row.children.every((cell) => cell.type.name === 'table_header');
    const hasHeader = rows.length > 1 && isHeader(rows[0]!) && !isHeader(rows[1]!);
    const cell = (node: Node) => {
      const { colspan, rowspan, align } = node.attrs;
      const content = node.children.map(inline).filter(Boolean).join('#parbreak()');
      const body = node.type.name === 'table_header' ? `strong[${content}]` : `[${content}]`;
      return `table.cell(colspan: ${colspan}, rowspan: ${rowspan}, align: ${align}, ${body})`;
    };
    const cells = (row: Node) => row.children.map(cell).join(', ');
    // A header that is repeated on every page can't share cells with the rows below it.
    const repeat = hasHeader && rows[0]!.children.every((c) => c.attrs.rowspan === 1);
    const parts = rows.map((row, i) => (i === 0 && repeat ? `table.header(${cells(row)})` : cells(row))).filter(Boolean);
    return `data-table(${columns}, (${hasHeader ? '1,' : ''}), ${parts.join(', ')})`;
  }

  function block(node: Node, pos: number, inList = false): string {
    switch (node.type.name) {
      case 'paragraph':
        return inline(node);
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
        return `#heading-block(${node.attrs.level}, ${number ? str(number) : 'none'})[${inline(node)}]${label(node)}`;
      }
      case 'quote':
        return `#quoted[${blocks(node, pos + 1)}]`;
      case 'code_block':
        return node.childCount
          ? `#code(${node.attrs.language ? str(String(node.attrs.language)) : 'none'}, ${str(node.textContent)})`
          : '';
      case 'bullet_list':
        return list(node, pos, inList, 'list');
      case 'ordered_list':
        return list(node, pos, inList, `enum.with(start: ${node.attrs.start})`);
      case 'math_block': {
        const latex = String(node.attrs.latex);
        const number = numberAt.get(pos)?.number;
        // An empty equation still counts, because the editor shows its number.
        return `#display-math(${formula(latex.trim() ? latex : '\\;')}, ${number ? str(number) : 'none'})${label(node)}`;
      }
      case 'figure':
      case 'table_figure': {
        const isTable = node.type.name === 'table_figure';
        const content = isTable ? table(node.child(1)) : image(node);
        const number = numberAt.get(pos)!.number;
        const name = isTable ? terms.table : terms.figure;
        return `#captioned(${str(isTable ? 'table' : 'image')}, ${str(name)}, ${str(number)}, [${inline(node.firstChild!)}], ${content})${label(node)}`;
      }
      case 'toc':
        return `#contents(${str(terms.contents)})`;
      case 'page_break':
        return '#pagebreak(weak: true)';
      case 'bibliography':
        return '';
      default:
        throw new Error(`Cannot export "${node.type.name}"`);
    }
  }

  const children = body.children;
  const front = (name: string) => children.find((node) => node.type.name === name);
  const title = front('title') ? plainText(front('title')!).trim() : '';
  const authors = front('authors') ? plainText(front('authors')!).trim() : '';
  const [lang, region] = settings.language.split('-');
  const info = [
    `title: ${title ? str(title) : 'none'}`,
    `authors: (${authors ? `${str(authors)},` : ''})`,
    `lang: ${str(lang!)}`,
    `region: ${region ? str(region) : 'none'}`,
    `header: ${settings.runningHeader && title ? str(title) : 'none'}`,
    `numbers: ${settings.pageNumbers}`,
  ].join(', ');

  const isFront = (node: Node) => ['title', 'subtitle', 'authors', 'affiliation', 'abstract'].includes(node.type.name);
  let frontOpen = children.some((node) => isFront(node) && node.textContent + node.childCount !== '0');
  const parts: string[] = [];
  body.forEach((node, offset) => {
    if (frontOpen && !isFront(node)) {
      parts.push(`#v(${layout.front.after * layout.fontSizePt}pt, weak: true)`);
      frontOpen = false;
    }
    parts.push(block(node, offset));
  });

  return {
    source: `#import "/template.typ": *\n#show: modulo.with((${info}))\n\n${parts.filter(Boolean).join('\n\n')}\n`,
    formulas: [...formulas.keys()],
    layout: JSON.stringify(layout),
    files: [...files].map(([path, bytes]) => ({ path, bytes })),
    warnings,
  };
}
