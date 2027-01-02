import { t } from '../i18n';
/** One source from a BibTeX file. Field values still contain their LaTeX. */
export interface Entry {
  key: string;
  type: string;
  fields: Record<string, string>;
}

export interface Bibliography {
  entries: Map<string, Entry>;
  /** Where each entry stands in the file. */
  places: Map<string, [from: number, to: number]>;
  /** What could not be read, in words for people. */
  problems: string[];
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

/** Reads a BibTeX file. One damaged entry is reported and skipped, the others are kept. */
export function parseBibtex(source: string): Bibliography {
  const entries = new Map<string, Entry>();
  const places: Bibliography['places'] = new Map();
  const problems: string[] = [];
  const strings = new Map(MONTHS.map((month) => [month, month]));
  let at = 0;

  const space = () => {
    for (;;) {
      while (/\s/.test(source[at] ?? '')) at++;
      if (source[at] !== '%') return;
      while (at < source.length && source[at] !== '\n') at++;
    }
  };
  const fail = (what: string): never => {
    throw new Error(what);
  };
  const expect = (char: string) => {
    space();
    if (source[at] !== char) fail(`“${char}” is missing`);
    at++;
  };
  const name = () => {
    space();
    const start = at;
    while (at < source.length && !/[\s{}()=,#"%]/.test(source[at]!)) at++;
    return source.slice(start, at);
  };
  /** Text up to a closing sign, with braces inside it balanced. */
  const until = (close: '}' | '"') => {
    const start = at;
    for (let depth = 0; at < source.length; at++) {
      const char = source[at]!;
      if (char === '\\') at++;
      else if (char === close && depth === 0) return source.slice(start, at++);
      else if (char === '{') depth++;
      else if (char === '}') depth--;
    }
    return fail('a closing brace or quotation mark is missing');
  };
  const value = () => {
    let text = '';
    do {
      space();
      if (source[at] === '{') {
        at++;
        text += until('}');
      } else if (source[at] === '"') {
        at++;
        text += until('"');
      } else {
        const word = name();
        if (!word) fail('a value is missing');
        text += strings.get(word.toLowerCase()) ?? word;
      }
      space();
    } while (source[at] === '#' && ++at);
    return text.replace(/\s+/g, ' ').trim();
  };

  while ((at = source.indexOf('@', at)) >= 0) {
    const start = at++;
    let key = '';
    try {
      const type = name().toLowerCase();
      space();
      // An "@" in the text between entries, such as an address.
      if (!type || (source[at] !== '{' && source[at] !== '(')) continue;
      const close = source[at++] === '{' ? '}' : ')';
      if (type === 'comment' || type === 'preamble') {
        if (close === '}') until('}');
        continue;
      }
      if (type === 'string') {
        const word = name().toLowerCase();
        expect('=');
        strings.set(word, value());
        expect(close);
        continue;
      }
      key = name();
      if (!key) fail('the entry has no key');
      const fields: Record<string, string> = {};
      for (;;) {
        space();
        if (source[at] === ',') {
          at++;
          continue;
        }
        if (source[at] === close) break;
        const field = name().toLowerCase();
        if (!field) fail('a field has no name');
        expect('=');
        fields[field] = value();
        space();
        if (source[at] !== ',' && source[at] !== close) fail(`a comma is missing after “${field}”`);
      }
      at++;
      if (entries.has(key)) problems.push(t('“{key}” appears twice. The first one is used.', { key }));
      else {
        entries.set(key, { key, type, fields });
        places.set(key, [start, at]);
      }
    } catch (error) {
      const line = source.slice(0, start).split('\n').length;
      problems.push(key ? t('“{key}” in line {line} can’t be read.', { key, line }) : t('The entry in line {line} can’t be read.', { line }));
      // Continue with the next entry that begins on its own line.
      const next = source.slice(start + 1).search(/\n\s*@/);
      at = next < 0 ? source.length : start + 1 + next;
    }
  }
  // A chapter can leave what it shares with the others to the entry of the whole volume.
  for (const entry of entries.values()) {
    const whole = entry.fields.crossref && entries.get(entry.fields.crossref);
    if (!whole || whole === entry) continue;
    const { title, ...shared } = whole.fields;
    entry.fields = { ...shared, ...(title ? { booktitle: title } : {}), ...entry.fields };
  }
  if (!entries.size && !problems.length && source.trim()) problems.push(t('No sources found. Paste the contents of a .bib file.'));
  return { entries, places, problems };
}

const ACCENTS: Record<string, string> = {
  '"': '\u0308', "'": '\u0301', '`': '\u0300', '^': '\u0302', '~': '\u0303', '=': '\u0304', '.': '\u0307',
  c: '\u0327', v: '\u030c', u: '\u0306', H: '\u030b', k: '\u0328', r: '\u030a', b: '\u0331', d: '\u0323',
};
const LETTERS: Record<string, string> = {
  aa: 'å', AA: 'Å', o: 'ø', O: 'Ø', ae: 'æ', AE: 'Æ', oe: 'œ', OE: 'Œ', ss: 'ß', l: 'ł', L: 'Ł', i: 'ı', j: 'ȷ',
  TeX: 'TeX', LaTeX: 'LaTeX', BibTeX: 'BibTeX', dh: 'ð', DH: 'Ð', th: 'þ', TH: 'Þ', dj: 'đ', DJ: 'Đ', textendash: '–', textemdash: '—', textquoteright: '’', textquoteleft: '‘',
  ldots: '…', dots: '…', textregistered: '®', texttrademark: '™', copyright: '©', S: '§', textbackslash: '\\', textasciitilde: '~', slash: '/',
  textless: '<', textgreater: '>', textmu: 'µ', textdegree: '°', textpm: '±', texttimes: '×', textasciicircum: '^', textunderscore: '_', textbar: '|', textellipsis: '…',
  textquotedblleft: '“', textquotedblright: '”', textquotesingle: "'", textperiodcentered: '·', textbullet: '•', textsection: '§', texteuro: '€', pounds: '£', P: '¶', ng: 'ŋ', NG: 'Ŋ',
};
/** Commands that change how the following letters look. */
const LOOKS = /^(em|it|bf|sc|sl|tt|rm|sf|up|tiny|small|large|normalfont|itshape|bfseries|scshape|upshape|relax|protect|selectfont|ignorespaces|newblock|noindent)$/;
const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: '’', '#39': '’', nbsp: '\u00a0', ndash: '–', mdash: '—' };

/** LaTeX text as plain text: accents become letters, and braces and commands disappear. */
export function plainLatex(latex: string): string {
  return latex
    .replace(/\\(["'`^~=.]|[cvuHkrbd](?![a-zA-Z]))\s*(?:\{\s*(\\?[a-zA-Z]?)\s*\}|(\\[ij](?![a-zA-Z])|[a-zA-Z]))/g, (_all, sign: string, braced?: string, bare?: string) => {
      const letter = (braced ?? bare ?? '').replace('\\', '');
      return (letter + ACCENTS[sign]!).normalize('NFC');
    })
    .replace(/\\(?:url|href\{[^}]*\})\s*(?=\{)/g, '')
    .replace(/<\/?(?:i|b|em|strong|sub|sup|scp|inf)>/gi, '')
    .replace(/\\([a-zA-Z]+)(\s*)(?=(\{?))/g, (_all, command: string, space: string, brace: string) => LETTERS[command] ?? (brace || LOOKS.test(command) ? '' : command + space))
    .replace(/\\([&%$#_{}])/g, (_all, char: string) => ({ '{': '\u0001', '}': '\u0002' })[char] ?? char)
    .replace(/\\[,;: ]/g, ' ')
    .replace(/\\[-/!]/g, '')
    .replace(/[{}]/g, '')
    .replace(/\u0001/g, '{')
    .replace(/\u0002/g, '}')
    .replace(/~/g, '\u00a0')
    .replace(/---/g, '—')
    .replace(/--/g, '–')
    .replace(/``/g, '“')
    .replace(/''/g, '”')
    .replace(/&(amp|lt|gt|quot|apos|#39|nbsp|ndash|mdash);/g, (_all, name: string) => ENTITIES[name]!)
    .normalize('NFC');
}

export interface Name {
  given: string;
  family: string;
}

const depthSplit = (text: string, separator: RegExp): string[] => {
  const parts: string[] = [];
  let depth = 0;
  let from = 0;
  for (let i = 0; i < text.length; i++) {
    if (text[i] === '\\') i++;
    else if (text[i] === '{') depth++;
    else if (text[i] === '}') depth--;
    else if (depth === 0) {
      const match = separator.exec(text.slice(i));
      if (match?.index === 0) {
        parts.push(text.slice(from, i));
        i += match[0].length - 1;
        from = i + 1;
      }
    }
  }
  return [...parts, text.slice(from)].map((part) => part.trim()).filter(Boolean);
};

/** Reads an author list. "others" is returned as a flag. */
export function parseNames(field: string): { names: Name[]; others: boolean } {
  const parts = depthSplit(field, /^\s+and\s+/i);
  const others = parts.at(-1)?.toLowerCase() === 'others';
  const names = (others ? parts.slice(0, -1) : parts).map((part): Name => {
    const pieces = depthSplit(part, /^,/);
    if (pieces.length >= 2) {
      const family = plainLatex(pieces[0]!);
      return { family: pieces.length > 2 ? `${family} ${plainLatex(pieces[1]!)}` : family, given: plainLatex(pieces.at(-1)!) };
    }
    const words = depthSplit(part, /^[\s~]+/);
    // "Ludwig van Beethoven": the family name starts at the first word in small letters.
    const particle = words.findIndex((word, i) => i > 0 && i < words.length - 1 && /^\p{Ll}/u.test(plainLatex(word)));
    const split = particle > 0 ? particle : words.length - 1;
    return { given: plainLatex(words.slice(0, split).join(' ')), family: plainLatex(words.slice(split).join(' ')) };
  });
  return { names, others };
}
