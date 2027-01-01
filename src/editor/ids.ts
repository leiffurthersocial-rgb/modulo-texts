import type { Node } from 'prosemirror-model';
import { Plugin, type EditorState, type Transaction } from 'prosemirror-state';
import { hasId } from '../schema/schema';

const LETTERS = 'abcdefghijklmnopqrstuvwxyz0123456789';
export function newId(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(10)), (byte) => LETTERS[byte % LETTERS.length]).join('');
}

function numbered(doc: Node): { id: string | null; pos: number }[] {
  const found: { id: string | null; pos: number }[] = [];
  doc.descendants((node, pos) => {
    if (hasId(node)) found.push({ id: node.attrs.id as string | null, pos });
    return !node.isTextblock;
  });
  return found;
}

/** Gives every heading, equation, figure and table its own id. Null when they all have one already. */
export function fillIds(state: EditorState, before?: EditorState, steps: readonly Transaction[] = []): Transaction | null {
  const all = numbered(state.doc);
  const groups = Map.groupBy(all, ({ id }) => id);
  const renew = (groups.get(null) ?? []).map(({ pos }) => pos);
  const repeated = [...groups].filter(([id, group]) => id !== null && group.length > 1);
  if (repeated.length > 0) {
    // After pasting a copy, references must keep pointing at the original, wherever the copy went.
    const original = new Map<string | null, number>();
    for (const { id, pos } of before ? numbered(before.doc) : []) {
      let mapped: number | null = pos;
      for (const tr of steps) {
        const result = tr.mapping.mapResult(mapped);
        if (result.deletedAfter) { mapped = null; break; }
        mapped = result.pos;
      }
      if (mapped !== null) original.set(id, mapped);
    }
    for (const [id, group] of repeated) {
      const keep = group.find(({ pos }) => pos === original.get(id)) ?? group[0];
      renew.push(...group.filter((entry) => entry !== keep).map(({ pos }) => pos));
    }
  }
  if (renew.length === 0) return null;
  const tr = state.tr;
  for (const pos of renew) tr.setNodeAttribute(pos, 'id', newId());
  return tr;
}

export const uniqueIds = () =>
  new Plugin({
    appendTransaction: (transactions, before, state) =>
      transactions.some((tr) => tr.docChanged) ? fillIds(state, before, transactions) : null,
  });
