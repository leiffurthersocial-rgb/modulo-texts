import { parseBibtex } from './bibtex';
import { t } from '../i18n';

/** Every DOI in a text, such as an address or a list of references, each once. */
export function findDois(text: string): string[] {
  let plain = text;
  try { plain = decodeURIComponent(text); } catch { /* A per cent sign that belongs to the text. */ }
  const found = (plain.match(/10\.\d{4,9}\/[^\s"<>]+/g) ?? []).map((doi) => {
    let end = doi.replace(/[.,;:'”’\]}]+$/, '');
    // A closing bracket belongs to the sentence unless it was opened in the DOI.
    while (/[).,;]$/.test(end) && (!end.endsWith(')') || end.split(')').length > end.split('(').length)) end = end.slice(0, -1);
    return end;
  });
  return found.filter((doi, i) => found.findIndex((other) => other.toLowerCase() === doi.toLowerCase()) === i);
}

const again = () => new Error(t('The list of publications can’t answer right now. Try again in a minute, or paste BibTeX.'));
const ENTITIES: Record<string, string> = { amp: '\\&', lt: '<', gt: '>', quot: '"', nbsp: ' ', '#39': '’' };

/** Takes the remains of web pages out of a field. */
const tidy = (value: string) =>
  value.replace(/<\/?[a-z][^>]*>/gi, '').replace(/&(\w+|#39);/g, (whole, name: string) => ENTITIES[name] ?? whole).replace(/(?<!\\)&/g, '\\&').replace(/\s+/g, ' ').trim();

const FIELDS = ['author', 'editor', 'title', 'journal', 'booktitle', 'publisher', 'volume', 'number', 'pages', 'year', 'month', 'doi', 'url', 'isbn'];

/** Asks Crossref, where publishers register their articles, for one publication. Nothing but the DOI is sent. */
export async function lookUpDoi(doi: string, ask: typeof fetch = fetch): Promise<string> {
  let response: Response;
  try {
    response = await ask(`https://api.crossref.org/works/${encodeURIComponent(doi)}/transform/application/x-bibtex`, { signal: AbortSignal.timeout(15_000), credentials: 'omit', referrerPolicy: 'no-referrer' });
  } catch {
    throw new Error(t('Looking up a DOI needs an internet connection. Everything else works without one.'));
  }
  if (response.status === 404) throw new Error(t('{doi} isn’t known to Crossref. Check it, or paste BibTeX instead.', { doi }));
  if (response.status === 429) throw new Error(t('These were too many requests at once. Wait a minute and try again.'));
  if (!response.ok) throw again();
  const [entry] = parseBibtex(await response.text()).entries.values();
  if (!entry) throw again();
  const fields = FIELDS.flatMap((name) => {
    const value = tidy(entry.fields[name] ?? '');
    return value && !(name === 'url' && entry.fields.doi) ? [`  ${name} = {${value}}`] : [];
  });
  return `@${entry.type}{${entry.key},\n${fields.join(',\n')}\n}`;
}

/** Adds sources that came with a pasted text. Its citations use their keys, so they stay, and the first one of a key counts. */
export function withSources(bibliography: string, added: string): string {
  const known = parseBibtex(bibliography).entries;
  return [...parseBibtex(added).entries.values()].every(({ key }) => known.has(key)) ? bibliography : [bibliography.trim(), added.trim()].filter(Boolean).join('\n\n');
}

/** Adds entries to a document's sources. One that is there already isn't added again. */
export function addSources(bibliography: string, added: string): { bibliography: string; keys: string[] } {
  const known = parseBibtex(bibliography).entries;
  const byDoi = new Map([...known.values()].flatMap(({ key, fields }) => (fields.doi ? [[fields.doi.toLowerCase(), key] as const] : [])));
  const [entry] = parseBibtex(added).entries.values();
  if (!entry) return { bibliography, keys: [] };
  const same = byDoi.get(entry.fields.doi?.toLowerCase() ?? '');
  if (same) return { bibliography, keys: [same] };
  let key = entry.key;
  for (let i = 1; known.has(key); i++) key = entry.key + String.fromCharCode(97 + i);
  const text = key === entry.key ? added : added.replace(`{${entry.key},`, `{${key},`);
  return { bibliography: [bibliography.trim(), text.trim()].filter(Boolean).join('\n\n'), keys: [key] };
}

/** The sources without one of them. Everything else in the file stays as it is. */
export function removeSource(bibliography: string, key: string): string {
  const place = parseBibtex(bibliography).places.get(key);
  if (!place) return bibliography;
  return [bibliography.slice(0, place[0]).trimEnd(), bibliography.slice(place[1]).trimStart()].filter(Boolean).join('\n\n');
}
