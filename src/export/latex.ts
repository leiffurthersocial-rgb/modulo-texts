import { citationsOf, sourcesOf } from '../citations/citations';
import { placeIn, shortNames } from '../citations/format';
import type { Segment } from '../citations/format';
import type { Mark, Node } from 'prosemirror-model';
import { renderMath } from '../math/render';
import { computeNumbering, type Label } from '../numbering/numbering';
import { termsFor } from '../numbering/terms';
import { plainText, type ModuloDocument } from '../schema/document';
import type { DocumentSettings } from '../schema/settings';
import { layoutFor } from '../template/layout';
import { collectImages, type ExportAsset, type SourceExport } from './images';
import { t } from '../i18n';

/** How many lists, and how many numbered ones, a block is inside of. */
interface Depth { lists: number; numbered: number }
const TOP: Depth = { lists: 0, numbered: 0 };

const SPECIAL: Record<string, string> = {
  '\\': '\\textbackslash{}', '{': '\\{', '}': '\\}', $: '\\$', '&': '\\&', '#': '\\#', _: '\\_', '%': '\\%',
  '~': '\\textasciitilde{}', '^': '\\textasciicircum{}', '"': '\\textquotedbl{}', "'": '\\textquotesingle{}', '`': '\\textasciigrave{}',
  '<': '\\textless{}', '>': '\\textgreater{}', '|': '\\textbar{}', '\u00a0': '~', '\u202f': '\\,', '\u2009': '\\,', '\u00ad': '\\-',
  '−': '\\ensuremath{-}', '×': '\\ensuremath{\\times}', '·': '\\ensuremath{\\cdot}', '±': '\\ensuremath{\\pm}', '≈': '\\ensuremath{\\approx}', '≠': '\\ensuremath{\\neq}',
  '≤': '\\ensuremath{\\leq}', '≥': '\\ensuremath{\\geq}', '→': '\\ensuremath{\\rightarrow}', '←': '\\ensuremath{\\leftarrow}', '⇒': '\\ensuremath{\\Rightarrow}',
  '∞': '\\ensuremath{\\infty}', '∝': '\\ensuremath{\\propto}', '√': '\\ensuremath{\\surd}', '∂': '\\ensuremath{\\partial}', '∈': '\\ensuremath{\\in}',
  '°': '\\ensuremath{^{\\circ}}', '′': '\\ensuremath{\'}',
};
const GREEK = 'α alpha β beta γ gamma δ delta ε varepsilon ζ zeta η eta θ theta ι iota κ kappa λ lambda μ mu ν nu ξ xi π pi ρ rho σ sigma τ tau υ upsilon φ varphi χ chi ψ psi ω omega Γ Gamma Δ Delta Θ Theta Λ Lambda Ξ Xi Π Pi Σ Sigma Φ Phi Ψ Psi Ω Omega'.split(' ');
for (let i = 0; i < GREEK.length; i += 2) SPECIAL[GREEK[i]!] = `\\ensuremath{\\${GREEK[i + 1]}}`;
SPECIAL.µ = SPECIAL.μ!;

const escape = (text: string) =>
  [...text.toWellFormed().replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '')]
    .map((char) => SPECIAL[char] ?? char)
    .join('')
    // Two hyphens would become a dash.
    .replace(/-(?=-)/g, '-{}');

const escapeUrl = (url: string) => url.replace(/[\\{}^ "<>]/g, (char) => encodeURIComponent(char)).replace(/[%#&]/g, '\\$&');

const WRAP: Record<string, (content: string, mark: Mark) => string> = {
  link: (content, mark) => `\\href{${escapeUrl(String(mark.attrs.href))}}{${content}}`,
  bold: (content) => `\\textbf{${content}}`,
  italic: (content) => `\\emph{${content}}`,
  underline: (content) => `\\underline{${content}}`,
  smallcaps: (content) => `\\textsc{${content}}`,
  superscript: (content) => `\\textsuperscript{${content}}`,
  subscript: (content) => `\\textsubscript{${content}}`,
  code: (content) => `\\texttt{${content}}`,
};

const BABEL: Record<DocumentSettings['language'], string> = {
  'en-GB': 'british', 'de-DE': 'ngerman', fr: 'french',
};

/** Lines outside any environment, such as "a \\ b", which KaTeX accepts and LaTeX's equation does not. */
function bareLines(latex: string): boolean {
  let rest = latex;
  for (let before = ''; before !== rest; ) {
    before = rest;
    rest = rest.replace(/\\begin\{([^}]*)\}(?:(?!\\begin\{)[\s\S])*?\\end\{\1\}/g, '');
  }
  return /\\\\/.test(rest);
}

/** One numbered equation, whatever it is made of: LaTeX would otherwise number each line of an "align". */
export function displayMath(source: string): string {
  const latex = source
    .trim()
    .replace(/\n\s*\n/g, '\n')
    .replace(/^\\begin\{equation\*?\}([\s\S]*)\\end\{equation\*?\}$/, '$1')
    .replace(/\\(begin|end)\{(align|gather|alignat)\*?\}/g, (_all, side: string, name: string) => `\\${side}{${name === 'alignat' ? 'alignedat' : `${name}ed`}}`)
    .trim();
  if (!bareLines(latex)) return latex;
  const name = latex.includes('&') ? 'aligned' : 'gathered';
  return `\\begin{${name}}\n${latex}\n\\end{${name}}`;
}

/** A key that is safe inside \cite. */
const citeKey = (key: string) => key.replace(/[^\w:.+/-]/g, (c) => `-${c.codePointAt(0)!.toString(16)}-`);

/** Names that a co-author can read, such as "fig:cooling-curve", in place of the ones the editor made up. */
function labelNames(ordered: readonly Label[]): (id: string) => string {
  const names = new Map<string, string>();
  const used = new Set<string>();
  for (const { id, kind, text, number } of ordered) {
    if (!id) continue;
    const words = text.normalize('NFD').replace(/ß/g, 'ss').replace(/[\u0300-\u036f]/g, '').toLowerCase().match(/[a-z0-9]+/g) ?? [];
    const own = kind === 'equation' ? number : words.slice(0, 4).join('-').slice(0, 40);
    const base = `${{ heading: 'sec', equation: 'eq', figure: 'fig', table: 'tab' }[kind]}:${own || number || 'x'}`;
    let name = base;
    for (let i = 2; used.has(name); i++) name = `${base}-${i}`;
    used.add(name);
    names.set(id, name);
  }
  return (id) => names.get(id) ?? id;
}

/** Text that goes on behind an equation belongs to the paragraph before it. LaTeX takes a blank line for a new one. */
function joined(parts: readonly { node: Node; source: string }[]): string {
  const given = parts.filter(({ source }) => source);
  return given.map(({ node, source }, i) => {
    const next = given[i + 1];
    if (!next) return source;
    const isText = (each: Node) => each.type.name === 'paragraph';
    const goesOn = (next.node.type.name === 'math_block' && isText(node)) || (node.type.name === 'math_block' && isText(next.node) && /^\p{Ll}/u.test(next.node.textContent));
    return source + (goesOn ? '\n' : '\n\n');
  }).join('');
}

/** A document as LaTeX source, for journals and co-authors who want it. */
export function toLatex(document: ModuloDocument, assets: ReadonlyMap<string, ExportAsset>): SourceExport {
  const { body, settings } = document;
  const citations = citationsOf(document);
  const numeric = settings.citationStyle === 'numeric';
  const listed = body.children.find((node) => node.type.name === 'bibliography');
  const cited = new Set(citations.sources.map(({ key }) => key));
  const isCited = (node: Node) => node.type.name === 'citation' && numeric && listed !== undefined && cited.size > 0;
  const terms = termsFor(settings.language);
  const layout = layoutFor(settings);
  const { labels, ordered } = computeNumbering(body, settings);
  const nameOf = labelNames(ordered);
  const images = collectImages(assets);
  const notes: string[] = [];
  /** Footnotes inside a float are lost by LaTeX, so their text is set after it. */
  let floating: string[] | null = null;

  const math = (latex: string) => {
    if (renderMath(latex, false).error === null) return `$${latex.trim().replace(/\n\s*\n/g, '\n')}$`;
    notes.push(t('This formula has an error and is written as plain text: {source}', { source: latex }));
    return `\\texttt{${escape(latex.replace(/\s+/g, ' '))}}`;
  };

  const { entries } = sourcesOf(document.bibliography);
  /** Neighbours share their brackets, as on the page. One with a page number needs its own. */
  function cite(nodes: readonly Node[]): string {
    let out = '';
    for (let i = 0; i < nodes.length; ) {
      const { key, page, named } = nodes[i]!.attrs as { key: string; page: string; named: boolean };
      const isPlain = (node: Node | undefined) => node && !node.attrs.page && !node.attrs.named;
      let end = i + 1;
      if (isPlain(nodes[i])) while (isPlain(nodes[end])) end++;
      const place = placeIn(page, settings.language);
      out += `${named ? `${escape(shortNames(entries.get(key)!, settings.language))}~` : ''}\\cite${place ? `[{${escape(place)}}]` : ''}{${nodes.slice(i, end).map((node) => citeKey(String(node.attrs.key))).join(',')}}`;
      i = end;
    }
    return out;
  }

  function inlineNode(node: Node): string {
    switch (node.type.name) {
      case 'text':
        return escape(node.text!);
      case 'hard_break':
        return '\\\\{}\n';
      case 'math_inline':
        return String(node.attrs.latex).trim() ? math(String(node.attrs.latex)) : '';
      case 'footnote': {
        if (!floating) return `\\footnote{${inline(node)}}`;
        floating.push(inline(node));
        return '\\protect\\footnotemark{}';
      }
      case 'citation':
        // \cite only works with a list of sources. One that is missing there is printed as a question mark.
        return isCited(node) ? cite([node]) : escape(citations.byNode.get(node)!);
      case 'cross_ref': {
        const label = labels.get(String(node.attrs.target));
        if (!label || (!label.number && !label.text)) return '\\textbf{??}';
        if (!label.number) return `\\hyperref[${nameOf(label.id)}]{${escape(terms.quotes[0] + label.text + terms.quotes[1])}}`;
        const number = label.kind === 'equation' ? `\\eqref{${nameOf(label.id)}}` : `\\ref{${nameOf(label.id)}}`;
        const name = label.kind === 'heading' ? terms.section : terms[label.kind];
        return node.attrs.form === 'number' ? number : `${escape(name)}~${number}`;
      }
      default:
        throw new Error(`Cannot export "${node.type.name}"`);
    }
  }

  function marked(nodes: readonly Node[], depth: number): string {
    let out = '';
    for (let i = 0; i < nodes.length; ) {
      const mark = nodes[i]!.marks[depth];
      let end = i + 1;
      if (!mark && isCited(nodes[i]!)) {
        while (end < nodes.length && !nodes[end]!.marks.length && isCited(nodes[end]!)) end++;
        out += cite(nodes.slice(i, end));
      } else if (!mark) out += inlineNode(nodes[i]!);
      else {
        while (end < nodes.length && nodes[end]!.marks[depth]?.eq(mark)) end++;
        out += WRAP[mark.type.name]!(marked(nodes.slice(i, end), depth + 1), mark);
      }
      i = end;
    }
    return out;
  }
  const inline = (node: Node) => marked(node.children, 0);
  const label = (node: Node) => (node.attrs.id ? `\\label{${nameOf(String(node.attrs.id))}}` : '');

  const paragraph = (node: Node) => {
    const text = inline(node).replace(/(\\\\\{\}\n)+$/, '');
    const indent = { true: '\\noindent\\hspace*{1.3em}', false: '\\noindent{}' }[String(node.attrs.indent)] ?? '';
    return indent && text ? indent + text : text.startsWith('\\\\') ? `\\leavevmode${text}` : text;
  };
  const blocks = (node: Node, depth: Depth = TOP) => joined(node.children.map((child) => ({ node: child, source: block(child, depth) })));

  function list(node: Node, depth: Depth): string {
    const ordered = node.type.name === 'ordered_list';
    const name = ordered ? 'enumerate' : 'itemize';
    const counter = ['enumi', 'enumii', 'enumiii', 'enumiv'][depth.numbered];
    const start = Number(node.attrs.start ?? 1);
    const inside = { lists: depth.lists + 1, numbered: depth.numbered + (ordered ? 1 : 0) };
    // LaTeX stops at four levels.
    if (depth.lists >= 4) return node.children.map((item) => `-- ${blocks(item, inside)}`).join('\n\n');
    const items = node.children.map((item) => `\\item{} ${blocks(item, inside)}`);
    return [`\\begin{${name}}`, ...(ordered && start !== 1 && counter ? [`\\setcounter{${counter}}{${start - 1}}`] : []), ...items, `\\end{${name}}`].join('\n');
  }

  function float(name: 'figure' | 'table' | 'table*', content: () => string): string {
    const before = floating;
    const inside = (floating = []);
    const body = content();
    floating = before;
    const offset = inside.length - 1;
    const texts = inside.map((text, i) => `\\footnotetext[\\numexpr\\value{footnote}-${offset - i}\\relax]{${text}}`);
    return [`\\begin{${name}}[htbp]`, '\\centering', body, `\\end{${name}}`, ...texts].join('\n');
  }

  const caption = (node: Node) => `\\caption[{${escape(plainText(node))}}]{${inline(node)}}`;

  const columnsOf = (node: Node) => node.firstChild!.children.reduce((sum, cell) => sum + Number(cell.attrs.colspan), 0);
  function table(node: Node): string {
    const rows = node.children;
    const columns = columnsOf(node);
    const wide = rows.some((row) => row.children.some((cell) => cell.childCount > 1 || cell.textContent.length > 32));
    const align = (cell: Node) => ({ center: 'c', right: 'r' })[String(cell.attrs.align)] ?? 'l';
    const width = (0.96 / columns).toFixed(3);
    const wrapped = { l: '\\raggedright', c: '\\centering', r: '\\raggedleft' } as Record<string, string>;
    const column = (kind: string, span = 1) => (wide ? `>{${wrapped[kind]}\\arraybackslash}p{${(Number(width) * span).toFixed(3)}\\linewidth}` : kind);
    const model = rows.at(-1)!.children;
    const kinds = model.length === columns ? model.map(align) : Array.from({ length: columns }, () => 'l');
    const spec = kinds.map((kind) => column(kind)).join('');
    const covered = new Map<number, number>();
    const lines = rows.map((row) => {
      const cells: string[] = [];
      let at = 0;
      const skip = () => {
        while ((covered.get(at) ?? 0) > 0) {
          covered.set(at, covered.get(at)! - 1);
          cells.push('');
          at++;
        }
      };
      for (const cell of row.children) {
        skip();
        const colspan = Number(cell.attrs.colspan);
        const rowspan = Number(cell.attrs.rowspan);
        let text = cell.children.map(paragraph).join(' \\newline ');
        if (cell.type.name === 'table_header' && text) text = `\\textbf{${text}}`;
        if (rowspan > 1) text = `\\multirow{${rowspan}}{*}{${text}}`;
        const differs = align(cell) !== kinds[at];
        cells.push(colspan > 1 || differs ? `\\multicolumn{${colspan}}{${column(align(cell), colspan)}}{${text}}` : text);
        for (let i = 0; i < colspan; i++) covered.set(at + i, rowspan - 1);
        at += colspan;
      }
      skip();
      // A cell that begins with "[" would otherwise be read as a distance after the line end.
      return `${cells.join(' & ')} \\\\{}`;
    });
    const hasHeader = rows.length > 1 && rows[0]!.children.every((cell) => cell.type.name === 'table_header');
    const inner = hasHeader ? [lines[0]!, '\\midrule', ...lines.slice(1)] : lines;
    return [`\\begin{tabular}{${spec}}`, '\\toprule', ...inner.map((line) => line.replace(/\\\\\{\}$/, '\\\\')), '\\bottomrule', '\\end{tabular}'].join('\n');
  }

  function block(node: Node, depth: Depth): string {
    switch (node.type.name) {
      case 'paragraph':
        return paragraph(node);
      case 'heading': {
        const command = ['section', 'subsection', 'subsubsection'][Number(node.attrs.level) - 1];
        const words = inline(node).replaceAll('\\footnote{', '\\protect\\footnote{');
        // One without a number is still listed in the contents.
        if (!node.attrs.numbered && settings.numberHeadings) return `\\${command}*{${words}}\\addcontentsline{toc}{${command}}{${escape(plainText(node))}}${label(node)}`;
        return `\\${command}[{${escape(plainText(node))}}]{${words}}${label(node)}`;
      }
      case 'quote':
        return `\\begin{quote}\n${blocks(node)}\n\\end{quote}`;
      case 'code_block': {
        const code = node.textContent.replaceAll('\t', '    ');
        if (!code.includes('\\end{verbatim}')) return `\\begin{verbatim}\n${code}\n\\end{verbatim}`;
        return code.split('\n').map((line) => `\\texttt{${escape(line).replaceAll(' ', '~')}}`).join('\\\\{}\n');
      }
      case 'bullet_list':
      case 'ordered_list':
        return list(node, depth);
      case 'math_block': {
        const latex = String(node.attrs.latex);
        // Left in when empty, so that the numbers stay the same as in the editor.
        if (!latex.trim()) return node.attrs.numbered ? `\\begin{equation}${label(node)}\n\\;\n\\end{equation}` : '';
        const name = node.attrs.numbered ? 'equation' : 'equation*';
        return `\\begin{${name}}${node.attrs.numbered ? label(node) : ''}\n${renderMath(latex, true).error === null ? displayMath(latex) : `\\text{${math(latex)}}`}\n\\end{${name}}`;
      }
      case 'figure': {
        const path = images.pathOf(node);
        return float('figure', () => {
          if (!path) notes.push(t('An image is missing.'));
          else if (path.endsWith('.svg')) notes.push(t('LaTeX can’t read SVG pictures. Convert them to PDF and change their file names in the source.'));
          const picture = path ? `\\includegraphics[width=${(Number(node.attrs.width) / 100).toFixed(2)}\\linewidth]{${path.replace(/\.svg$/, '.pdf')}}` : '\\fbox{Missing image}';
          return `${picture}\n${caption(node.firstChild!)}${label(node)}`;
        });
      }
      case 'table_figure':
        // A table with many columns goes across both columns of the page.
        return float(settings.columns === 2 && columnsOf(node.lastChild!) > 3 ? 'table*' : 'table', () => `${caption(node.firstChild!)}${label(node)}\n${table(node.lastChild!)}`);
      case 'toc':
        return '\\tableofcontents';
      case 'page_break':
        return '\\clearpage';
      case 'bibliography': {
        if (!citations.sources.length || node !== listed) return '';
        const line = (segments: Segment[]) => segments.map(({ text, italic, math: isMath, href }) => {
          const content = isMath ? math(text) : italic ? `\\emph{${escape(text)}}` : escape(text);
          return href ? `\\href{${href.replace(/[\\{}]/g, encodeURIComponent).replace(/[%#]/g, '\\$&')}}{${content}}` : content;
        }).join('');
        if (numeric) return `\\renewcommand{\\refname}{${escape(terms.bibliography)}}\n\\begin{thebibliography}{${citations.sources.length}}\n${citations.sources.map(({ key, segments }) => `\\bibitem{${citeKey(key)}} ${line(segments)}`).join('\n')}\n\\end{thebibliography}`;
        return `\\section*{${escape(terms.bibliography)}}\n{\\raggedright\n${citations.sources.map(({ segments }) => `\\hangindent=1.5em\\noindent ${line(segments)}\\par`).join('\n')}\n}`;
      }
      default:
        throw new Error(`Cannot export "${node.type.name}"`);
    }
  }

  const front = new Map<string, Node>();
  const main: { node: Node; source: string }[] = [];
  const add = (source: string, node = body) => main.push({ node, source });
  body.forEach((node) => {
    if (['title', 'subtitle', 'authors', 'affiliation', 'abstract'].includes(node.type.name)) front.set(node.type.name, node);
  });
  const line = (name: string) => (front.has(name) ? inline(front.get(name)!) : '');
  const title = [line('title'), line('subtitle') && `\\large ${line('subtitle')}`].filter(Boolean).join('\\\\[0.5em]\n');
  const author = [line('authors'), line('affiliation') && line('affiliation').split('\\\\{}\n').map((each) => `\\small ${each}`).join('\\\\\n')].filter(Boolean).join('\\\\\n');
  const head = [`\\title{${title}}`, `\\author{${author}}`, '\\date{}'];
  if (title || author) add('\\maketitle');
  if (front.has('abstract')) add(`\\begin{abstract}\n${blocks(front.get('abstract')!)}\n\\end{abstract}`);
  body.forEach((node) => {
    if (!front.has(node.type.name)) add(block(node, TOP), node);
  });
  const content = joined(main);

  const size = Math.min(12, Math.max(10, Math.round(settings.fontSize)));
  const used = (pattern: RegExp, name: string) => (pattern.test(content) ? [`\\usepackage{${name}}`] : []);
  const source = [
    `% ${escape(plainText(body.firstChild!)).slice(0, 80)}`,
    '% Made with Modulo Texts. Works with pdfLaTeX, XeLaTeX and LuaLaTeX.',
    `\\documentclass[${[`${size}pt`, ...(settings.columns === 2 ? ['twocolumn'] : []), ...(settings.titlePage ? ['titlepage'] : [])].join(',')}]{article}`,
    `\\usepackage[paperwidth=${layout.paper.widthMm}mm,paperheight=${layout.paper.heightMm}mm,hmargin=${layout.margin.xMm}mm,vmargin=${layout.margin.yMm}mm]{geometry}`,
    '\\usepackage{iftex}',
    '\\ifpdftex\n  \\usepackage[utf8]{inputenc}\n  \\usepackage[T1]{fontenc}\n  \\usepackage{lmodern}\n  \\usepackage{textcomp}\n\\fi',
    '\\usepackage{amsmath,amssymb,mathtools}',
    '\\ifpdftex\\else\n  \\usepackage{unicode-math}\n\\fi',
    `\\usepackage[${BABEL[settings.language]},shorthands=off]{babel}`,
    '\\usepackage{graphicx,array,booktabs,microtype}',
    ...used(/\\multirow\{/, 'multirow'),
    ...used(/\\b?cancel\{|\\xcancel\{/, 'cancel'),
    ...used(/\\bm\{/, 'bm'),
    ...(settings.lineSpacing >= 1.5 ? [`\\usepackage{setspace}\n\\setstretch{${(settings.lineSpacing / 1.2).toFixed(2)}}`] : []),
    ...(settings.lineNumbers ? ['\\usepackage{lineno}\n\\linenumbers'] : []),
    ...(layout.paragraph.gap ? ['\\usepackage{parskip}'] : []),
    '\\usepackage[hidelinks]{hyperref}',
    ...(settings.numberHeadings ? [] : ['\\setcounter{secnumdepth}{0}']),
    ...head,
    '',
    '\\begin{document}',
    content,
    '\\end{document}',
    '',
  ].join('\n');
  // Journals often ask for it. The document itself doesn't need it.
  if (citations.sources.length) images.files.set('sources.bib', new TextEncoder().encode(`${document.bibliography.trim()}\n`));
  return { source, files: images.files, notes };
}
