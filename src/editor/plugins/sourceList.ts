import type { Node } from 'prosemirror-model';
import { Plugin, type Transaction } from 'prosemirror-state';
import { schema } from '../../schema/schema';

const { citation, bibliography } = schema.nodes;

/** Whether one of the places that were changed has a citation now. Looks at nothing else, as this runs with every letter. */
function touchesCitation(transactions: readonly Transaction[], doc: Node): boolean {
  let found = false;
  transactions.forEach((tr, t) =>
    tr.mapping.maps.forEach((map, m) =>
      map.forEach((_from, _to, from, to) => {
        // Where the place is after everything that came later.
        const later = [tr.mapping.slice(m + 1), ...transactions.slice(t + 1).map((next) => next.mapping)];
        const start = later.reduce((pos, mapping) => mapping.map(pos, -1), from);
        const end = later.reduce((pos, mapping) => mapping.map(pos, 1), to);
        if (end > start) doc.nodesBetween(start, end, (node) => void (found ||= node.type === citation));
      }),
    ),
  );
  return found;
}

const has = (doc: Node, types: readonly unknown[]) => {
  let found = false;
  doc.descendants((node) => {
    found ||= types.includes(node.type);
    return !found;
  });
  return found;
};

/**
 * The first citation brings the list of sources, at the end. It doesn't matter whether it stands in the text or in a
 * footnote. Someone who deletes the list afterwards doesn't get it back with the next citation.
 */
export const sourceList = () =>
  new Plugin({
    appendTransaction: (transactions, before, state) => {
      if (!transactions.some((tr) => tr.docChanged) || transactions.some((tr) => tr.getMeta('history$'))) return null;
      if (!touchesCitation(transactions, state.doc) || has(before.doc, [citation]) || has(state.doc, [bibliography])) return null;
      return state.tr.insert(state.doc.content.size, bibliography!.create());
    },
  });
