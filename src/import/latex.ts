import { plainLatex } from '../citations/bibtex';
import { t } from '../i18n';
import { termsFor, type Language } from '../numbering/terms';
import { units } from './units';

const COMMANDS = /\\(?:(?:sub)*section|chapter|paragraph|begin|cite[pt]?|textbf|textit|emph|eqref|ref|footnote|item|documentclass|usepackage)\*?\s*[{[]/;
const FORMULA = /(?<![\\$\w])\$(?![\s$\d])[^$\n]*[\\^_{=][^$\n]*(?<!\s)\$(?!\d)|\$\$[^$]+\$\$|\\\[[^]+?\\\]|\\\([^]+?\\\)/;
const MARKDOWN = /^#{1,4} \S|^\s*\|.*\|\s*\n\s*\|[\s:|-]+\|\s*$|(?<![\w*])\*\*(?!\s)[^*\n]+(?<!\s)\*\*(?![\w*])|^```/m;

/** Whether a pasted text is the source of something better than plain lines. */
export function kindOfText(text: string): 'latex' | 'markdown' | 'table' | null {
  if (COMMANDS.test(text)) return 'latex';
  if (MARKDOWN.test(text) || FORMULA.test(text)) return 'markdown';
  const rows = text.replace(/\s*\n$/, '').split('\n').map((line) => line.split('\t').length);
  return rows.length > 1 && rows[0]! > 1 && rows.every((length) => length === rows[0]) ? 'table' : null;
}

/** The text between the braces that open at "from", and where it ends. */
function group(text: string, from: number): { inside: string; end: number } | null {
  if (text[from] !== '{') return null;
  for (let i = from, depth = 0; i < text.length; i++) {
    if (text[i] === '\\') i++;
    else if (text[i] === '{') depth++;
    else if (text[i] === '}' && --depth === 0) return { inside: text.slice(from + 1, i), end: i + 1 };
  }
  return null;
}

/** Puts something else in the place of a command with one argument, wherever it stands. */
function each(text: string, name: string, make: (inside: string) => string): string {
  const start = new RegExp(`\\\\(?:${name})\\*?(?:\\[[^\\]]*\\])?\\s*(?=\\{)`, 'g');
  let out = '';
  let at = 0;
  for (let match; (match = start.exec(text)); ) {
    const found = group(text, start.lastIndex);
    if (!found) continue;
    out += text.slice(at, match.index) + make(found.inside);
    at = start.lastIndex = found.end;
  }
  return out + text.slice(at);
}
/** Takes the first use of a command out, and returns what it said. */
function take(text: string, name: string): { rest: string; value: string | null } {
  let value: string | null = null;
  const rest = each(text, name, (inside) => {
    value ??= inside;
    return '';
  });
  return { rest, value };
}

const ENVIRONMENT = (name: string) => new RegExp(`\\\\begin\\{(${name})\\*?\\}(?:\\[[^\\]]*\\])?([^]*?)\\\\end\\{\\1\\*?\\}`, 'g');
const line = (text: string) => text.replace(/\s*\n\s*/g, ' ').trim();
const labelled = (label: string | null) => (label ? ` {#${label}}` : '');

/** What babel or polyglossia is set to. The last language babel is given is the main one. */
function languageOf(source: string): Language | null {
  const given = [/\\usepackage\s*\[([^\]]*)\]\s*\{babel\}/, /\\set(?:default|main)language(?:\[[^\]]*\])?\{([^}]*)\}/, /\\documentclass\s*\[([^\]]*)\]/].flatMap((each) => each.exec(source)?.[1] ?? []);
  for (const options of given) {
    const main = /main\s*=\s*(\w+)/.exec(options)?.[1];
    const names = main ? [main] : options.split(',').map((name) => name.trim()).reverse();
    for (const name of names) {
      if (/^(?:french|francais|frenchb|acadian|canadien)$/.test(name)) return 'fr';
      if (/^n?(?:german|austrian|swissgerman)$/.test(name)) return 'de-DE';
      if (/^(?:english|british|american|USenglish|UKenglish)$/.test(name)) return 'en-GB';
    }
  }
  return null;
}

/** The text form that src/import/text.ts reads, from the LaTeX people have in old papers and on Overleaf. */
export function latexToText(source: string, onNote: (note: string) => void = () => {}): string {
  // Formulas and code are put aside, so that nothing below changes them.
  const kept: string[] = [];
  const keep = (text: string) => `\uE000${kept.push(text) - 1}\uE001`;
  let text = source.replace(/\r\n?/g, '\n');
  text = text.replace(ENVIRONMENT('verbatim|lstlisting|minted'), (_all, name: string, code: string) =>
    `\n\n${keep(`\`\`\`\n${(name === 'minted' ? code.replace(/^\{[^}]*\}/, '') : code).replace(/^\n|\n$/g, '')}\n\`\`\``)}\n\n`);
  text = text.replace(/\\verb\*?([^\w\s])(.*?)\1/g, (_all, _sign, code: string) => keep(`\`${code}\``));
  const address = (url: string) => url.replace(/\\([_%&#~])/g, '$1');
  text = each(text, 'url', (url) => keep(`<${address(url)}>`)).replace(/\\href\{([^{}]*)\}\s*(?=\{)/g, (_all, url: string) => `\uE002${keep(`](<${address(url)}>)`)}`);
  // Remarks, with the line they are alone on.
  text = text.replace(/^[ \t]*%.*\n/gm, '').replace(/(?<!\\)%.*$/gm, '');

  const language = languageOf(text);
  const [open, close] = termsFor(language ?? 'en-GB').quotes;
  const signs = (input: string) => plainSigns(input).replace(/“/g, open).replace(/”/g, close);

  const body = /\\begin\{document\}([^]*?)(?:\\end\{document\}|$)/.exec(text)?.[1];
  const head: string[] = [];
  let whole = text;
  const front = (name: string) => {
    const { rest, value } = take(whole, name);
    whole = rest;
    return value;
  };
  const title = front('title');
  const authors = front('author');
  if (body !== undefined) whole = take(take(body, 'title').rest, 'author').rest;
  text = take(whole, 'date').rest;

  text = text.replace(/\\(?:input|include|subfile)\s*\{([^{}]+)\}/g, (_all, name: string) => {
    onNote(t('The text from “{name}” is missing. It is a file of its own: open that one too, and copy it in.', { name }));
    return '';
  });
  text = text.replace(ENVIRONMENT('equation|align|alignat|gather|multline|eqnarray|displaymath|math'), (all, name: string, inside: string) =>
    name === 'displaymath' ? `\n\n${keep(`$$\n${units(inside, true).trim()}\n$$`)}\n\n` : name === 'math' ? keep(`$${line(units(inside, true))}$`) : `\n\n${keep(units(all, true).trim())}\n\n`);
  text = text.replace(/\$\$([^$]+)\$\$|\\\[([^]+?)\\\]/g, (_all, a?: string, b?: string) => `\n\n${keep(`$$\n${units((a ?? b)!, true).trim()}\n$$`)}\n\n`);
  text = text.replace(/(?<!\\)\$((?:\\[^]|[^\\$])+)\$|\\\(([^]+?)\\\)/g, (_all, a?: string, b?: string) => keep(`$${line(units((a ?? b)!, true))}$`));
  text = units(text, false, keep);

  // Text commands. What has others inside is done from the inside out by repeating it.
  const words = (input: string): string => {
    let out = input;
    for (let round = 0, before = ''; out !== before && round < 5; round++) {
      before = out;
      out = each(out, 'textbf', (inside) => `<b>${inside}</b>`);
      out = each(out, 'emph|textit|textsl', (inside) => `<i>${inside}</i>`);
      out = each(out, 'underline', (inside) => `<u>${inside}</u>`);
      out = each(out, 'textsuperscript', (inside) => `<sup>${inside}</sup>`);
      out = each(out, 'textsubscript', (inside) => `<sub>${inside}</sub>`);
      out = each(out, 'textsc', (inside) => `<span style="font-variant: small-caps">${inside}</span>`);
      out = each(out, 'texttt', (inside) => keep(`\`${inside.replace(/\\([_%&#$])/g, '$1')}\``));
      out = each(out, 'textrm|textnormal|textsf|text|mbox', (inside) => inside);
      out = each(out, 'footnote', (inside) => `^[${line(inside)}]`);
    }
    for (let at; (at = out.indexOf('\uE002')) >= 0; ) {
      const end = out.indexOf('\uE001', at) + 1;
      const shown = group(out, end);
      out = `${out.slice(0, at)}[${shown?.inside ?? ''}${out.slice(at + 1, end)}${out.slice(shown?.end ?? end)}`;
    }
    out = out.replace(/\(\\ref\{([^{}]+)\}\)|\\(?:eq|page)?ref\{([^{}]+)\}/g, (_all, a?: string, b?: string) => keep(`[-@${(a ?? b)!.trim()}]`));
    out = out.replace(/\\(?:auto|[cC])ref\{([^{}]+)\}/g, (_all, names: string) => keep(names.split(',').map((name) => `@${name.trim()}`).join(', ')));
    out = out.replace(/\\(?:no)?cite[a-zA-Z]*\*?(?:\[[^\]]*\])*\{[^{}]+\}/g, (cite) => keep(cite));
    return out;
  };

  const abstracts: string[] = [];
  text = text.replace(ENVIRONMENT('abstract'), (_all, _name, inside: string) => {
    abstracts.push(signs(words(inside)).trim().split('\n').map((each) => `  ${each.trim()}`).join('\n'));
    return '';
  });
  // A thesis often has one in each of two languages.
  if (abstracts.length) head.push(`abstract: |\n${abstracts.join('\n\n')}`);
  text = text.replace(ENVIRONMENT('table|figure|wrapfigure|longtable'), (all, _name, inside: string) => {
    const captioned = take(inside, 'caption');
    const named = take(captioned.rest.includes('\\label') ? captioned.rest : captioned.value ?? '', 'label');
    const caption = line(words(take(captioned.value ?? '', 'label').rest));
    const picture = /\\includegraphics\*?(?:\[[^\]]*\])?\{([^{}]+)\}/.exec(inside)?.[1];
    if (picture) return `\n\n![${caption}](<${picture}>)${keep(labelled(named.value))}\n\n`;
    const table = /\\begin\{tabular[x*]?\}/.test(inside);
    if (!table) {
      onNote(t('The figure “{caption}” has no picture that can be taken over. Tap its frame to add one.', { caption: caption.replace(/<[^>]*>/g, '') || t('without a caption') }));
      return `\n\n![${caption}](placeholder)${keep(labelled(named.value))}\n\n`;
    }
    return table ? `\n\nTable: ${caption}${keep(labelled(named.value))}\n\n${captioned.rest.replace(/\\label\{[^{}]*\}/g, '')}\n\n` : all;
  });
  text = text.replace(/\\includegraphics\*?(?:\[[^\]]*\])?\{([^{}]+)\}/g, '\n\n![](<$1>)\n\n');
  text = text.replace(/\\begin\{(tabular[x*]?)\}(?:\[[^\]]*\])?(?:\{(?:[^{}]|\{[^{}]*\})*\}){1,2}([^]*?)\\end\{\1\}/g, (_all, _name, inside: string) => {
    const rows = words(each(inside, 'multirow\\{[^}]*\\}\\{[^}]*\\}', (cell) => cell))
      .replace(/\\multicolumn\{(\d+)\}\{[^{}]*\}\s*\{((?:[^{}]|\{[^{}]*\})*)\}/g, (_match, n: string, cell: string) => cell + ' &'.repeat(Number(n) - 1))
      .replace(/\\(?:hline|toprule|midrule|bottomrule|(?:cline|cmidrule)(?:\([^)]*\))?\{[^}]*\})/g, '')
      .split(/\\\\(?:\[[^\]]*\])?|\\tabularnewline/).map((row) => row.split(/(?<!\\)&/).map((cell) => line(signs(cell)).replaceAll('|', '\\|')))
      .filter((row) => row.some(Boolean));
    const width = Math.max(0, ...rows.map((row) => row.length));
    const written = rows.map((row) => `| ${[...row, ...Array<string>(width - row.length).fill('')].join(' | ')} |`);
    return rows.length ? `\n\n${keep([written[0], `|${'---|'.repeat(width)}`, ...written.slice(1)].join('\n'))}\n\n` : '';
  });

  // Only worth telling apart where other headings have a number.
  if (/\\(?:chapter|section)\s*[[{]/.test(text)) text = text.replace(/\\((?:sub)*section|chapter)\*\s*\{/g, '\\$1{\uE003');
  const levels: [string, string][] = [['chapter|section', '#'], ['subsection', '##'], ['subsubsection|paragraph|subparagraph', '###']];
  for (const [name, sign] of levels) text = each(text, name, (inside) => `\n\n${sign} ${line(words(inside))}\n\n`);
  // A name belongs to the heading it follows, and otherwise to nothing.
  text = text.replace(/^(#+ .*)\n\s*\\label\{([^{}]+)\}/gm, (_all, heading: string, name: string) => `${heading}${keep(labelled(name))}\n\n`).replace(/\\label\{[^{}]*\}/g, '')
    .replace(/^(#+ .*)\uE003(.*[^\uE001\n])$/gm, (_all, before: string, after: string) => `${before}${after}${keep(' {.unnumbered}')}`).replaceAll('\uE003', '');

  text = words(text);
  text = text.replace(ENVIRONMENT('quote|quotation'), (_all, _name, inside: string) => `\n\n${inside.trim().split('\n').map((each) => `> ${each.trim()}`).join('\n')}\n\n`);
  text = text.replace(/\\begin\{(theorem|lemma|definition|proof|corollary|proposition|remark|example|claim)\*?\}(?:\[([^\]]*)\])?\s*/g, (_all, name: string, of?: string) => `\n\n<b>${name[0]!.toUpperCase()}${name.slice(1)}${of ? ` (${of})` : ''}.</b> `)
    .replace(/\s*\\end\{(?:theorem|lemma|definition|proof|corollary|proposition|remark|example|claim)\*?\}/g, '\n\n');
  text = lists(text);
  text = text.replace(/\\(?:maketitle|centering|noindent|smallskip|medskip|bigskip|raggedright|appendix|par|hfill|vfill|protect)\b\s?/g, '').replace(/\\(?:bibliographystyle|bibliography|pagestyle|thispagestyle|vspace|hspace|setlength)\*?(?:\{[^{}]*\})+/g, '')
    .replace(/\\(?:newpage|clearpage|cleardoublepage|pagebreak)\b/g, '\n\n\\newpage\n\n').replace(/\\tableofcontents\b/g, '\n\n[toc]\n\n').replace(/\\(?:begin|end)\{(?:center|flushleft|flushright|document)\}/g, '\n\n');
  text = text.replace(/\\begin\{tikzpicture\}[^]*?\\end\{tikzpicture\}/g, '\n\n![](placeholder)\n\n');
  text = signs(text);
  const unknown = [...new Set([...text.matchAll(/\\\\([a-zA-Z]{2,})/g)].map(([, name]) => `\\${name}`))];
  if (unknown.length) onNote(t('These LaTeX commands aren’t known here and stand in the text just as they were: {names}.', { names: unknown.slice(0, 12).join(', ') }));

  const thankless = (value: string) => value.replace(/\\thanks\{(?:[^{}]|\{[^{}]*\})*\}/g, '');
  const people = (value: string) => line(signs(words(thankless(value).replace(/\s*\\and\s*/g, ', ')))).replace(/<br>.*$/, '');
  if (title) head.unshift(`title: ${line(signs(words(thankless(title))))}`, ...(authors ? [`authors: ${people(authors)}`] : []));
  // Without one, the first section must not be taken for it.
  else if (/\\(?:chapter|section)\b/.test(source)) head.unshift('title:');
  if (language) head.push(`language: ${language}`);
  const restore = (input: string): string => input.replace(/\uE000(\d+)\uE001/g, (_all, n: string) => restore(kept[Number(n)]!));
  const result = restore(text.replace(/\n{3,}/g, '\n\n').trim());
  return head.length ? `---\nmodulo: 1\n${restore(head.join('\n'))}\n---\n\n${result}` : result;
}

/** Signs and accents. Commands that aren't known stay as they were written. */
function plainSigns(text: string): string {
  return text
    .replace(/\\["'`^~=.](?:\{\\?[a-zA-Z]\}|\\?[a-zA-Z])|\\[cvuHkrb]\{[a-zA-Z]\}|\{?\\(?:ss|ae|oe|aa|o|l|AE|OE|AA|O|L)(?:\{\}|\}|\s|(?![a-zA-Z]))/g, (accent) => plainLatex(accent))
    .replace(/\\\\(?:\[[^\]]*\])?\s*/g, '<br>')
    .replace(/(^|[^\\])~/g, '$1\u00a0')
    .replace(/\\(?:og|guillemotleft)(?![a-zA-Z])(?:\{\})?\s*/g, '«\u00a0').replace(/\s*\\(?:fg|guillemotright)(?![a-zA-Z])(?:\{\})?/g, '\u00a0»')
    .replace(/``/g, '“').replace(/''/g, '”')
    .replace(/\\text(?:degree|celsius)(?![a-zA-Z])(?:\{\})?/g, (name) => (name.includes('celsius') ? '°C' : '°'))
    .replace(/(?<![-|])---(?![-|])/g, '—').replace(/(?<![-|])--(?![-|])/g, '–')
    .replace(/\\(?:ldots|dots|textellipsis)\b(?:\{\})?/g, '…')
    .replace(/\\(LaTeX|TeX)\b(?:\{\}|\\(?= ))?/g, '$1')
    .replace(/\\,/g, '\u202f').replace(/\\(?:quad|qquad|;|:| )/g, ' ')
    .replace(/\\([%&])/g, '$1').replace(/\\([_#{}])/g, '\\$1')
    // A backslash of a command that stays must be read as one.
    .replace(/\\(?=(?!newpage\b)[a-zA-Z])/g, '\\\\');
}

/** Lists from the inside out, as an inner one is moved in along with its item. */
function lists(text: string): string {
  const inner = /\\begin\{(itemize|enumerate|description)\}(?:\[[^\]]*\])?((?:(?!\\begin\{(?:itemize|enumerate|description)\})[^])*?)\\end\{\1\}/;
  let out = text;
  for (let match; (match = inner.exec(out)); ) {
    const [all, name, inside] = match as unknown as [string, string, string];
    const items = inside.split(/\\item\b/).slice(1).map((item, i) => {
      const content = item.replace(/^\s*\[([^\]]*)\]/, '<b>$1</b>').trim();
      // Only what was moved in by an inner list keeps its place.
      const lines = content.split('\n').map((each) => (/^(?: {4})*(?:- |\d+\. )/.test(each) ? each : each.trim()));
      return `${name === 'enumerate' ? `${i + 1}. ` : '- '}${lines.join('\n    ')}`;
    });
    out = `${out.slice(0, match.index)}\n\n${items.join('\n')}\n\n${out.slice(match.index + all.length)}`;
  }
  return out;
}
