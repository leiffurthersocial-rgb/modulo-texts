import { closeHistory } from 'prosemirror-history';
import type { Node } from 'prosemirror-model';
import { Plugin, PluginKey, type Command } from 'prosemirror-state';
import { Decoration, DecorationSet } from 'prosemirror-view';
import { schema } from '../schema/schema';

export interface Match {
  from: number;
  to: number;
}
export interface FindState {
  query: string;
  /** Capitals have to be the same. */
  exact: boolean;
  matches: readonly Match[];
  /** The match that is shown, or -1. */
  at: number;
}
type Change = { query: string; exact: boolean } | { at: number } | { after: number };

export const findKey = new PluginKey<FindState>('find');
const NOTHING: FindState = { query: '', exact: false, matches: [], at: -1 };

/** Signs that a keyboard has only one of stand for all that look alike. */
const ALIKE: Record<string, string> = { "'": "['’‘‚]", '"': '["“”„«»]', ' ': '\\s', '-': '[-‐–]' };
const pattern = (query: string, exact: boolean) =>
  new RegExp([...query].map((sign) => ALIKE[sign] ?? sign.replace(/[\\^$.*+?()[\]{}|/]/g, '\\$&')).join(''), exact ? 'gu' : 'giu');

function matchesIn(doc: Node, query: string, exact: boolean): Match[] {
  if (!query) return [];
  const wanted = pattern(query, exact);
  const matches: Match[] = [];
  doc.descendants((node, pos) => {
    if (!node.inlineContent) return;
    // Something else in the line is a sign that nobody types, as often as it is long, so that the places fit.
    const text = node.children.map((child) => (child.isText ? child.text! : '\ufffc'.repeat(child.nodeSize))).join('');
    for (const match of text.matchAll(wanted)) if (match[0]) matches.push({ from: pos + 1 + match.index, to: pos + 1 + match.index + match[0].length });
  });
  // A footnote is inside its paragraph, but comes up after all of that.
  return matches.sort((a, b) => a.from - b.from);
}
const firstFrom = (matches: readonly Match[], pos: number) => {
  const at = matches.findIndex(({ from }) => from >= pos);
  return at < 0 && matches.length ? 0 : at;
};

export const finder = () =>
  new Plugin<FindState>({
    key: findKey,
    state: {
      init: () => NOTHING,
      apply(tr, value) {
        const change = tr.getMeta(findKey) as Change | undefined;
        if (change && 'query' in change) {
          const matches = matchesIn(tr.doc, change.query, change.exact);
          // While more letters are typed, the match stays the one that was shown.
          return { ...change, matches, at: firstFrom(matches, value.matches[value.at]?.from ?? tr.selection.from) };
        }
        if (change && 'at' in change) return { ...value, at: change.at };
        if (!tr.docChanged || !value.query) return value;
        const matches = matchesIn(tr.doc, value.query, value.exact);
        const shown = value.matches[value.at];
        return { ...value, matches, at: change ? firstFrom(matches, change.after) : shown ? firstFrom(matches, tr.mapping.map(shown.from)) : firstFrom(matches, tr.selection.from) };
      },
    },
    props: {
      decorations(state) {
        const { matches, at } = findKey.getState(state)!;
        return matches.length ? DecorationSet.create(state.doc, matches.map(({ from, to }, i) => Decoration.inline(from, to, { class: i === at ? 'found is-current' : 'found' }))) : null;
      },
    },
  });

/** Marks every place where the words stand. An empty search ends it. */
export const find = (query: string, exact: boolean): Command => (state, dispatch) => {
  dispatch?.(state.tr.setMeta(findKey, { query, exact } satisfies Change));
  return true;
};

/** To the next match, or with -1 to the one before. */
export const stepTo = (by: 1 | -1): Command => (state, dispatch) => {
  const { matches, at } = findKey.getState(state)!;
  if (!matches.length) return false;
  dispatch?.(state.tr.setMeta(findKey, { at: (at + by + matches.length) % matches.length } satisfies Change));
  return true;
};

const written = (doc: Node, { from, to }: Match, text: string) =>
  text ? [schema.text(text, doc.resolve(from).marksAcross(doc.resolve(to)))] : [];

export const replaceFound = (text: string): Command => (state, dispatch) => {
  const { matches, at } = findKey.getState(state)!;
  const match = matches[at];
  if (!match) return false;
  dispatch?.(closeHistory(state.tr.replaceWith(match.from, match.to, written(state.doc, match, text))).setMeta(findKey, { after: match.from + text.length } satisfies Change));
  return true;
};

export const replaceAllFound = (text: string): Command => (state, dispatch) => {
  const { matches } = findKey.getState(state)!;
  if (!matches.length) return false;
  const { tr } = state;
  for (const match of matches.toReversed()) tr.replaceWith(match.from, match.to, written(state.doc, match, text));
  dispatch?.(closeHistory(tr));
  return true;
};
