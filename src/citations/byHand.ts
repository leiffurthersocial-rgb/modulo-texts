import { parseNames } from './bibtex';

export type SourceKind = 'article' | 'book' | 'website';
export interface HandSource {
  kind: SourceKind;
  /** As one writes them: "Jane Orr, Max Muster" or "Orr, Jane; Muster, Max". */
  authors: string;
  title: string;
  year: string;
  /** The journal of an article, the publisher of a book, the address of a website. */
  where: string;
  volume?: string;
  pages?: string;
}

/** The names, one by one. Commas part them unless they stand between family and given name. */
export function splitAuthors(text: string): string[] {
  const pieces = text.split(/\s*(?:;|\n|\s&\s|\s(?:and|und|et)\s)\s*/).map((piece) => piece.trim()).filter(Boolean);
  return pieces.flatMap((piece) => {
    const parts = piece.split(/\s*,\s*/).filter(Boolean);
    return parts.length > 1 && parts.every((part) => /\s/.test(part)) ? parts : [piece.replace(/,$/, '')];
  });
}

const safe = (text: string) => text.trim().replace(/\s+/g, ' ').replace(/\\/g, '').replace(/[&%$#_{}]/g, '\\$&');

/** An entry for what was typed into the form. */
export function entryFrom({ kind, authors, title, year, where, volume = '', pages = '' }: HandSource): string {
  // Several words without a given name, such as "World Health Organization", stay together in braces when the person asks for it with quotes.
  const names = splitAuthors(authors).map((name) => (/^["“„«].*["”“»]$/.test(name) ? `{${safe(name.slice(1, -1))}}` : safe(name))).join(' and ');
  const family = parseNames(names).names[0]?.family ?? title.split(' ')[0] ?? '';
  const key = `${family.normalize('NFD').replace(/ß/g, 'ss').replace(/[^a-zA-Z0-9]/g, '').toLowerCase() || 'source'}${year.replace(/\D/g, '').slice(0, 4)}`;
  const place = { article: 'journal', book: 'publisher', website: 'url' }[kind];
  // An address is used as it is, apart from signs that would end the field.
  const fields: [string, string][] = [
    ['author', names], ['title', safe(title)], [place, kind === 'website' ? where.trim().replace(/[{}\s]/g, encodeURIComponent) : safe(where)], ['year', safe(year)], ['volume', safe(volume)], ['pages', safe(pages).replace(/\s*[-–—]+\s*/g, '--')],
  ];
  return `@${kind === 'website' ? 'misc' : kind}{${key},\n${fields.filter(([, value]) => value).map(([name, value]) => `  ${name} = {${value}}`).join(',\n')}\n}`;
}
