import type { Node } from 'prosemirror-model';
import type { Language } from '../numbering/terms';
import type { ModuloDocument } from '../schema/document';
import { parseBibtex, type Bibliography, type Entry } from './bibtex';
import { formatEntry, placeIn, shortNames, sortKey, yearOf, type CitationStyle, type Segment } from './format';

export interface Source {
  key: string;
  /** "[3]" in a numbered list, otherwise null. */
  label: string | null;
  segments: Segment[];
}

export interface Citations {
  /** What each citation reads as, by its position. */
  texts: Map<number, string>;
  /** The same by node, for the exporters. */
  byNode: Map<Node, string>;
  /** A citation that stands alone. */
  textOf: (node: Node) => string;
  /** Keys that are cited but not in the list of sources. */
  missing: Set<string>;
  /** The sources that are cited, in the order of the bibliography. */
  sources: Source[];
}

const collators = new Map<Language, Intl.Collator>();
function collatorFor(language: Language): Intl.Collator {
  let collator = collators.get(language);
  if (!collator) collators.set(language, (collator = new Intl.Collator(language)));
  return collator;
}

let lastSources: Source[] = [];
/** The list from the last time if it is the same, so that it is only drawn again when something changed. */
function unchanged(sources: Source[]): Source[] {
  const isSame = sources.length === lastSources.length && sources.every(({ key, label, segments }, i) => {
    const before = lastSources[i]!;
    return key === before.key && label === before.label && segments === before.segments;
  });
  return isSame ? lastSources : (lastSources = sources);
}

/** Works out every citation and the bibliography. Like all numbers, they are never stored in the document. */
export function computeCitations(body: Node, entries: ReadonlyMap<string, Entry>, style: CitationStyle, language: Language): Citations {
  const found: { node: Node; pos: number; key: string; place: string; named: boolean; first: boolean; last: boolean }[] = [];
  body.descendants((node, pos, parent, index) => {
    if (node.type.name !== 'citation') return;
    const named = node.attrs.named === true;
    // One that names its author has brackets of its own.
    const joins = (i: number) => !named && parent?.maybeChild(i)?.type === node.type && parent.child(i).attrs.named !== true;
    found.push({ node, pos, key: String(node.attrs.key), place: placeIn(String(node.attrs.page), language), named, first: !joins(index - 1), last: !joins(index + 1) });
  });

  const cited = [...new Set(found.map(({ key }) => key))].flatMap((key) => entries.get(key) ?? []);
  if (style === 'author-year') {
    const { compare } = collatorFor(language);
    cited.sort((a, b) => compare(sortKey(a), sortKey(b)));
  }

  // Two works by the same people in the same year become 2020a and 2020b.
  const short = (entry: Entry) => `${shortNames(entry, language)}, ${yearOf(entry) ?? '–'}`;
  const same = new Map<string, Entry[]>();
  for (const entry of cited) {
    const group = same.get(short(entry));
    if (group) group.push(entry);
    else same.set(short(entry), [entry]);
  }
  const suffix = (entry: Entry) => {
    const group = same.get(short(entry))!;
    return style === 'author-year' && group.length > 1 ? String.fromCharCode(97 + (group.indexOf(entry) % 26)) : '';
  };

  const marks = new Map(cited.map((entry, i) => [entry.key, style === 'numeric' ? String(i + 1) : short(entry) + suffix(entry)]));
  const [open, close, between] = style === 'numeric' ? ['[', ']', ', '] : ['(', ')', '; '];
  const texts = new Map<number, string>();
  const byNode = new Map<Node, string>();
  // Citations directly next to each other share their brackets: "[1, 2]".
  const markOf = (key: string) => marks.get(key) ?? `${key}?`;
  const named = (key: string, place: string) => {
    const entry = entries.get(key);
    if (!entry) return open + markOf(key) + close;
    const inside = style === 'numeric' ? markOf(key) : (yearOf(entry) ?? '–') + suffix(entry);
    return `${shortNames(entry, language)}\u00a0${open}${inside}${place && `, ${place}`}${close}`;
  };
  for (const { node, pos, key, place, named: isNamed, first, last } of found) {
    // "[1, p. 5, 2]" could be read as two pages.
    const text = isNamed ? named(key, place) : `${first ? open : ''}${markOf(key)}${place && `, ${place}`}${last ? close : place ? '; ' : between}`;
    texts.set(pos, text);
    byNode.set(node, text);
  }
  return {
    texts,
    byNode,
    textOf: (node) => {
      const key = String(node.attrs.key);
      const place = placeIn(String(node.attrs.page), language);
      return byNode.get(node) ?? (node.attrs.named === true ? named(key, place) : `${open}${markOf(key)}${place && `, ${place}`}${close}`);
    },
    missing: new Set(found.map(({ key }) => key).filter((key) => !marks.has(key))),
    sources: unchanged(cited.map((entry, i) => ({ key: entry.key, label: style === 'numeric' ? `[${i + 1}]` : null, segments: formatEntry(entry, style, language, suffix(entry)) }))),
  };
}

let last: { source: string; bibliography: Bibliography } | undefined;
/** Reads a document's sources. The result is kept, as this is asked for with every letter typed. */
export function sourcesOf(source: string): Bibliography {
  if (last?.source !== source) last = { source, bibliography: parseBibtex(source) };
  return last.bibliography;
}

export const citationsOf = ({ body, settings, bibliography }: ModuloDocument): Citations =>
  computeCitations(body, sourcesOf(bibliography).entries, settings.citationStyle, settings.language);
