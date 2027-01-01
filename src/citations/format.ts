import type { Language } from '../numbering/terms';
import type { DocumentSettings } from '../schema/settings';
import { parseNames, plainLatex, type Entry, type Name } from './bibtex';

export type CitationStyle = DocumentSettings['citationStyle'];

/** A piece of a formatted source. */
export interface Segment {
  text: string;
  italic?: boolean;
  /** The text is LaTeX to be set as a formula. */
  math?: boolean;
  href?: string;
}

interface Words { and: string; etAl: string; volume: string; issue: string; pages: string; page: string; edition: string; editors: string; in: string; noDate: string; thesis: string; masters: string }
const english: Words = { and: 'and', etAl: 'et al.', volume: 'vol.', issue: 'no.', pages: 'pp.', page: 'p.', edition: 'ed.', editors: 'Ed.', in: 'in', noDate: 'n.d.', thesis: 'Ph.D. thesis', masters: 'Master’s thesis' };
const german: Words = { and: 'und', etAl: 'et al.', volume: 'Bd.', issue: 'Nr.', pages: 'S.', page: 'S.', edition: 'Aufl.', editors: 'Hrsg.', in: 'in', noDate: 'o. J.', thesis: 'Dissertation', masters: 'Masterarbeit' };
/** "2nd" from "2", "Second" and "2nd". */
function edition(given: string, language: Language, words: Words): string {
  const n = Number(/^\d+/.exec(given)?.[0] ?? ['first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth'].indexOf(given.toLowerCase()) + 1);
  if (!n || (/^\d/.test(given) && !/^\d+\s*(st|nd|rd|th|\.|e|ère|ème)?$/i.test(given))) return /\bed\b|Aufl|éd\b/i.test(given) ? given : `${given} ${words.edition}`;
  if (language.startsWith('de')) return `${n}. ${words.edition}`;
  if (language === 'fr') return `${n}${n === 1 ? 're' : 'e'} ${words.edition}`;
  const ending = n % 100 > 10 && n % 100 < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th';
  return `${n}${ending} ${words.edition}`;
}
const WORDS: Record<Language, Words> = {
  'en-GB': english, 'en-US': english, 'de-DE': german, 'de-CH': german,
  fr: { and: 'et', etAl: 'et al.', volume: 'vol.', issue: 'nº', pages: 'p.', page: 'p.', edition: 'éd.', editors: 'dir.', in: 'dans', noDate: 's. d.', thesis: 'thèse de doctorat', masters: 'mémoire de master' },
  it: { and: 'e', etAl: 'et al.', volume: 'vol.', issue: 'n.', pages: 'pp.', page: 'p.', edition: 'ed.', editors: 'a cura di', in: 'in', noDate: 's.d.', thesis: 'tesi di dottorato', masters: 'tesi di laurea magistrale' },
};

/** Results are kept for as long as the entry is, because every letter typed asks for all of them again. */
function kept<T>(work: (entry: Entry, ...more: string[]) => T): (entry: Entry, ...more: string[]) => T {
  const results = new WeakMap<Entry, Map<string, T>>();
  return (entry, ...more) => {
    let own = results.get(entry);
    if (!own) results.set(entry, (own = new Map()));
    const key = more.join(' ');
    if (!own.has(key)) own.set(key, work(entry, ...more));
    return own.get(key)!;
  };
}

const people = kept((entry) => parseNames(entry.fields.author || entry.fields.editor || ''));
export const yearOf = (entry: Entry): string | null => /\d{4}/.exec(entry.fields.year ?? entry.fields.date ?? '')?.[0] ?? (entry.fields.year ? plainLatex(entry.fields.year) : null);

/** "J. P.", also for "Jean Paul", "J.P." and "JP". */
const initials = (given: string) =>
  given.split(/[\s\u00a0]+/).filter(Boolean)
    .map((name) => name.split('-').map((part) => (/^\p{Lu}{2,3}$/u.test(part) ? [...part] : part.split('.').filter(Boolean)).map((word) => `${[...word][0]}.`).join('\u00a0')).filter(Boolean).join('-'))
    .join('\u00a0');

/** "Müller", "Müller and Meier", "Müller et al." */
export const shortNames: (entry: Entry, language: Language) => string = kept((entry, language) => {
  const words = WORDS[language as Language];
  const { names, others } = people(entry);
  const [first, second] = names;
  if (!first) return plainLatex(entry.fields.title ?? entry.key).replace(/^(.{40}\S*).*$/, '$1…');
  if (names.length > 2 || others) return `${first.family} ${words.etAl}`;
  return second ? `${first.family} ${words.and} ${second.family}` : first.family;
});

/** "p. 12" from "12", "pp. 3–5" from "3-5". Anything else, such as "ch. 3", stays as it is. */
export function placeIn(page: string, language: Language): string {
  const words = WORDS[language];
  const given = page.trim().replace(/^(?:pp?|S|Seiten?|pages?)\.?[\s\u00a0]*(?=\d)/i, '');
  if (!/^\d/.test(given)) return given;
  const pages = given.replace(/\s*[-–—]+\s*/g, '–');
  return `${/[–,]/.test(pages) ? words.pages : words.page}\u00a0${pages}`;
}

/** What to sort an alphabetical list by. */
export const sortKey = kept((entry): string => {
  const names = people(entry).names.map(({ family, given }) => `${family} ${given}`).join(' ');
  return `${names || plainLatex(entry.fields.title ?? entry.key)} ${yearOf(entry) ?? ''}`;
});

function nameList(names: Name[], others: boolean, style: CitationStyle, words: Words): string {
  const one = ({ given, family }: Name) => (!given ? family : style === 'numeric' ? `${initials(given)}\u00a0${family}` : `${family}, ${initials(given)}`);
  const limit = style === 'numeric' ? 6 : 20;
  const cut = others || names.length > limit;
  const shown = (names.length > limit ? names.slice(0, style === 'numeric' ? 1 : limit - 1) : names).map(one);
  if (cut) return `${shown.join(', ')}${shown.length > 1 ? ',' : ''} ${words.etAl}`;
  if (shown.length < 2) return shown.join('');
  const comma = shown.length > 2 && words === english ? ',' : '';
  return `${shown.slice(0, -1).join(', ')}${comma} ${words.and} ${shown.at(-1)}`;
}

/** Formulas in titles stay formulas. */
function rich(latex: string, italic = false): Segment[] {
  return latex.split(/((?<!\\)\$(?:\\.|[^$\\])+\$)/).filter(Boolean).map((part) =>
    /^\$.+\$$/.test(part) ? { text: part.slice(1, -1), math: true } : { text: plainLatex(part), ...(italic ? { italic } : {}) });
}

function address(fields: Record<string, string>): Segment | null {
  const doi = fields.doi && plainLatex(fields.doi).replace(/^(https?:\/\/(dx\.)?doi\.org\/|doi:\s*)/i, '').trim();
  if (doi) return { text: `doi:${doi}`, href: `https://doi.org/${encodeURI(doi)}` };
  const given = [fields.url, fields.howpublished].find((value) => value && /^\s*(\\url\s*)?\{*https?:/i.test(value));
  const url = given?.replace(/\\url\s*(?=\{)/, '').replace(/\\([%#&_~])/g, '$1').replace(/[{}]/g, '').trim();
  if (url && /^https?:\/\//i.test(url)) return { text: url, href: url };
  if (fields.eprint && /arxiv/i.test(`${fields.archiveprefix} ${fields.eprinttype} ${fields.journal}`)) {
    return { text: `arXiv:${fields.eprint}`, href: `https://arxiv.org/abs/${encodeURI(fields.eprint)}` };
  }
  return null;
}

/** One source as it appears in the bibliography, without its number. */
export const formatEntry = (entry: Entry, style: CitationStyle, language: Language, suffix = ''): Segment[] => formatted(entry, style, language, suffix);
const formatted = kept((entry, style, language, suffix) => format(entry, style as CitationStyle, language as Language, suffix!));
function format(entry: Entry, style: CitationStyle, language: Language, suffix: string): Segment[] {
  const { fields: f, type } = entry;
  const words = WORDS[language];
  const text = (name: string) => plainLatex(f[name] ?? '').trim();
  const numeric = style === 'numeric';
  const { names, others } = people(entry);
  const who = nameList(names, others, style, words) + (!f.author && f.editor ? ` (${words.editors})` : '');
  const year = (yearOf(entry) ?? words.noDate) + suffix;
  const whole = ['book', 'phdthesis', 'mastersthesis', 'thesis', 'proceedings', 'manual', 'techreport', 'report', 'booklet', 'collection'].includes(type);
  const container = f.journal || f.journaltitle || f.booktitle;

  // Each part is a list of segments. Parts are joined with commas (numeric) or full stops (author and year).
  const parts: Segment[][] = [];
  if (who && numeric) parts.push([{ text: who }]);
  if (f.title) parts.push(numeric && !whole ? [{ text: '“' }, ...rich(f.title), { text: '”' }] : rich(f.title, whole));

  const place: Segment[][] = [];
  if (container) {
    const inside = Boolean(f.booktitle) && !f.journal && !f.journaltitle;
    place.push([...(inside ? [{ text: `${numeric ? words.in : words.in.replace(/^./, (c) => c.toUpperCase())} ` }] : []), ...rich(container, true)]);
  }
  if (numeric) {
    if (text('volume')) place.push([{ text: `${words.volume}\u00a0${text('volume')}` }]);
    if (text('number') || text('issue')) place.push([{ text: `${words.issue}\u00a0${text('number') || text('issue')}` }]);
  } else if (text('volume')) {
    const issue = text('number') || text('issue');
    place.push([{ text: text('volume'), italic: true }, ...(issue ? [{ text: `(${issue})` }] : [])]);
  }
  if (text('edition')) place.push([{ text: edition(text('edition'), language, words) }]);
  if (type === 'phdthesis' || (type === 'thesis' && !/master/i.test(f.type ?? ''))) place.push([{ text: words.thesis }]);
  if (type === 'mastersthesis' || (type === 'thesis' && /master/i.test(f.type ?? ''))) place.push([{ text: words.masters }]);
  // A journal is found without the company behind it, which DOI services always name.
  const publisher = (type === 'article' && container ? '' : text('publisher')) || text('school') || text('institution') || text('organization') || text('howpublished').replace(/^https?:\S+$/i, '');
  const town = text('address') || text('location');
  if (publisher) place.push([{ text: town && !publisher.includes(town) ? `${town}: ${publisher}` : publisher }]);
  const pages = text('pages').replace(/\s*[-–—]+\s*/g, '–');
  if (pages) place.push([{ text: numeric || !f.volume ? `${/[–,]/.test(pages) ? words.pages : words.page}\u00a0${pages}` : pages }]);
  const link = address(f);

  const out: Segment[] = [];
  const add = (segments: Segment[], separator: string) => {
    if (!segments.length) return;
    const before = out.at(-1);
    // No "?." or "..", and no second comma after one in the text.
    if (before && separator) out.push({ text: /[.?!]$/.test(before.text) && !before.math && separator.startsWith('.') ? separator.slice(1) : separator });
    out.push(...segments);
  };
  if (numeric) {
    for (const part of [...parts, ...place, [{ text: year }], ...(link ? [[link]] : [])]) add(part, ', ');
  } else {
    if (who) out.push({ text: `${who} (${year})` });
    for (const part of parts) add(part, '. ');
    if (!who) out.push({ text: ` (${year})` });
    place.forEach((part, i) => add(part, i === 0 ? '. ' : ', '));
    if (link) add([link], '. ');
  }
  if (!out.length) out.push({ text: entry.key });
  if (!/[.?!]$/.test(out.at(-1)!.text) || out.at(-1)!.href) out.push({ text: '.' });
  return merge(out);
}

/** Joins neighbours that look the same. */
function merge(segments: Segment[]): Segment[] {
  const out: Segment[] = [];
  for (const segment of segments) {
    const last = out.at(-1);
    if (last && !last.math && !segment.math && last.italic === segment.italic && last.href === segment.href) last.text += segment.text;
    else if (segment.text) out.push({ ...segment });
  }
  return out;
}
