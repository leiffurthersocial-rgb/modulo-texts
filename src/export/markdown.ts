import { citationsOf } from '../citations/citations';
import type { Segment } from '../citations/format';
import type { Mark, Node } from 'prosemirror-model';
import { computeNumbering, referenceText } from '../numbering/numbering';
import { termsFor } from '../numbering/terms';
import type { ModuloDocument } from '../schema/document';
import { displayMath } from './latex';
import { collectImages, type ExportAsset, type SourceExport } from './images';
import { t } from '../i18n';

const escape = (text: string) => text.replace(/[\\`*_[\]<>$|~^]/g, '\\$&').replace(/&(?=#?\w+;)/g, '\\&');
/** Characters that only mean something at the start of a line. */
const escapeStart = (line: string) => line.replace(/^(\s*)([#+\-=:]|\d+[.)])(?=\s|$|[-=])/, (_all, space: string, sign: string) =>
  /^\d/.test(sign) ? `${space}${sign.slice(0, -1)}\\${sign.at(-1)}` : `${space}\\${sign}`);

/** Spaces at the ends move outside, as "** bold **" isn't bold in Markdown. */
const around = (sign: string) => (content: string) => {
  const [, before = '', inner = '', after = ''] = /^(\s*)([\s\S]*?)(\s*)$/.exec(content)!;
  return inner ? `${before}${sign}${inner}${sign}${after}` : content;
};
const WRAP: Record<string, (content: string, mark: Mark) => string> = {
  link: (content, mark) => `[${content}](<${String(mark.attrs.href).replace(/[<>]/g, encodeURIComponent)}>)`,
  bold: around('**'),
  italic: around('*'),
  underline: (content) => `<u>${content}</u>`,
  smallcaps: (content) => `<span style="font-variant: small-caps">${content}</span>`,
  superscript: (content) => `<sup>${content}</sup>`,
  subscript: (content) => `<sub>${content}</sub>`,
};

function codeSpan(text: string): string {
  const fence = '`'.repeat(Math.max(0, ...[...text.matchAll(/`+/g)].map(([run]) => run.length)) + 1);
  const space = /^`|`$|^\s.*\s$/.test(text) ? ' ' : '';
  return fence + space + text + space + fence;
}

const indent = (text: string, first: string) => {
  const rest = ' '.repeat(first.length);
  return text.split('\n').map((line, i) => (i === 0 ? first + line : line && rest + line)).join('\n');
};

/** A document as Markdown, readable on its own, with formulas in dollar signs as GitHub, Pandoc and Obsidian expect. */
export function toMarkdown(document: ModuloDocument, assets: ReadonlyMap<string, ExportAsset>): SourceExport {
  const { body, settings } = document;
  const citations = citationsOf(document);
  const terms = termsFor(settings.language);
  const { ordered, labels } = computeNumbering(body, settings);
  const images = collectImages(assets);
  const footnotes: string[] = [];
  const notes: string[] = [];
  // Numbered elements are visited in the order they were counted in.
  let counted = 0;
  /** In a table, a bar would end the cell, even in a formula or code. */
  let inTable = false;
  const nextNumber = () => ordered[counted++]!.number;

  function inlineNode(node: Node): string {
    switch (node.type.name) {
      case 'text':
        return node.marks.some((mark) => mark.type.name === 'code') ? codeSpan(node.text!).replace(/\|/g, inTable ? '\\|' : '|') : escape(node.text!);
      case 'hard_break':
        return '\\\n';
      case 'math_inline': {
        const latex = String(node.attrs.latex).trim().replace(/\s*\n\s*/g, ' ');
        return latex && `$${inTable ? latex.replace(/\\\\|\\?\|/g, (bar) => ({ '\\|': '\\Vert ', '|': '\\vert ' })[bar] ?? bar).trim() : latex}$`;
      }
      case 'footnote': {
        const number = footnotes.push('');
        footnotes[number - 1] = indent(inline(node), `[^${number}]: `);
        return `[^${number}]`;
      }
      case 'citation':
        return escape(citations.byNode.get(node)!);
      case 'cross_ref':
        return escape(referenceText(labels.get(String(node.attrs.target)), node.attrs.form as 'full' | 'number', settings.language) ?? '??');
      default:
        throw new Error(`Cannot export "${node.type.name}"`);
    }
  }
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
  const oneLine = (node: Node) => inline(node).replace(/\\\n/g, ' ');
  const paragraph = (node: Node) => inline(node).replace(/(\\\n)+$/, '').split('\n').map(escapeStart).join('\n');
  const blocks = (node: Node) => node.children.map(block).filter(Boolean).join('\n\n');

  function table(node: Node): string {
    const grid: string[][] = [];
    node.forEach((row, _offset, y) => {
      const line = (grid[y] ??= []);
      let x = 0;
      row.forEach((cell) => {
        while (line[x] !== undefined) x++;
        inTable = true;
        const text = cell.children.map(oneLine).join('<br>');
        inTable = false;
        // Markdown has no merged cells. The text stays in the first one.
        for (let dy = 0; dy < Number(cell.attrs.rowspan); dy++) {
          for (let dx = 0; dx < Number(cell.attrs.colspan); dx++) (grid[y + dy] ??= [])[x + dx] = dx || dy ? '' : text;
        }
        x += Number(cell.attrs.colspan);
      });
    });
    const rows = grid.slice(0, node.childCount);
    const columns = Math.max(...rows.map((row) => row.length));
    const hasHeader = node.firstChild!.children.every((cell) => cell.type.name === 'table_header');
    const align = node.lastChild!.children.map((cell) => ({ center: ':-:', right: '--:' })[String(cell.attrs.align)] ?? '---');
    const print = (row: string[]) => `| ${Array.from({ length: columns }, (_, i) => row[i] ?? '').join(' | ')} |`;
    const ruler = print(Array.from({ length: columns }, (_, i) => align[i] ?? '---'));
    return [...(hasHeader ? [print(rows[0]!)] : [print([])]), ruler, ...rows.slice(hasHeader ? 1 : 0).map(print)].join('\n');
  }

  function block(node: Node): string {
    switch (node.type.name) {
      case 'title':
        return node.childCount ? `# ${oneLine(node)}` : '';
      case 'subtitle':
      case 'authors':
        return paragraph(node);
      case 'affiliation':
        return around('*')(paragraph(node));
      case 'abstract':
        return `**${terms.abstract}**\n\n${blocks(node)}`;
      case 'paragraph':
        return paragraph(node);
      case 'heading': {
        const number = nextNumber();
        return `${'#'.repeat(Number(node.attrs.level) + 1)} ${number ? `${number} ` : ''}${oneLine(node)}`;
      }
      case 'quote':
        return blocks(node).split('\n').map((line) => `> ${line}`.trimEnd()).join('\n');
      case 'code_block': {
        const fence = '`'.repeat(Math.max(2, ...[...node.textContent.matchAll(/`+/g)].map(([run]) => run.length)) + 1);
        return `${fence}${node.attrs.language}\n${node.textContent}\n${fence}`;
      }
      case 'bullet_list':
        return node.children.map((item) => indent(blocks(item), '- ')).join('\n');
      case 'ordered_list':
        return node.children.map((item, i) => indent(blocks(item), `${Number(node.attrs.start) + i}. `)).join('\n');
      case 'math_block': {
        const number = nextNumber();
        const latex = displayMath(String(node.attrs.latex));
        return latex ? `$$\n${latex}${number && !/\\tag\b/.test(latex) ? ` \\tag{${number}}` : ''}\n$$` : '';
      }
      case 'figure': {
        const number = nextNumber();
        const path = images.pathOf(node);
        if (!path) notes.push(t('An image is missing.'));
        const text = oneLine(node.firstChild!);
        return `![${escape(String(node.attrs.alt) || `${terms.figure} ${number}`)}](${path ?? 'missing'})\n\n**${terms.figure} ${number}.** ${text}`.trimEnd();
      }
      case 'table_figure': {
        const title = `**${terms.table} ${nextNumber()}.** ${oneLine(node.firstChild!)}`.trimEnd();
        return `${title}\n\n${table(node.lastChild!)}`;
      }
      case 'toc':
        return [`**${terms.contents}**`, '', ...ordered.filter((l) => l.kind === 'heading' && l.text).map((l) => `${'  '.repeat(l.level - 1)}- ${l.number ? `${l.number} ` : ''}${escape(l.text)}`)].join('\n');
      case 'page_break':
        return '---';
      case 'bibliography': {
        const line = (segments: Segment[]) => segments.map(({ text, italic, math, href }) => (math ? `$${text}$` : href ? `[${escape(text)}](<${href}>)` : italic ? `*${escape(text)}*` : escape(text))).join('');
        return citations.sources.length ? [`# ${terms.bibliography}`, ...citations.sources.map(({ label, segments }) => `${label ? `${escape(label)} ` : ''}${line(segments)}`)].join('\n\n') : '';
      }
      default:
        throw new Error(`Cannot export "${node.type.name}"`);
    }
  }

  const content = blocks(body);
  return { source: [content, footnotes.join('\n')].filter(Boolean).join('\n\n') + '\n', files: images.files, notes };
}
