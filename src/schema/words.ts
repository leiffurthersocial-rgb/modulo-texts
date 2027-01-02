import type { Node } from 'prosemirror-model';
import type { Selection } from 'prosemirror-state';

const WORD = /[\p{L}\p{N}]+(?:[’'.,\-‐][\p{L}\p{N}]+)*/gu;
const count = (text: string) => text.match(WORD)?.length ?? 0;

/** Counts the words between two positions. Footnotes count; an inline formula is one word. */
export function countWords(body: Node, from = 0, to = body.content.size): number {
  let words = 0;
  const countIn = (holder: Node, start: number) => {
    let text = '';
    holder.forEach((node, offset) => {
      const pos = start + offset;
      if (pos >= to || pos + node.nodeSize <= from) return;
      if (node.isText) text += node.text!.slice(Math.max(0, from - pos), to - pos);
      else if (node.type.name === 'math_inline') text += ' x ';
      else if (node.type.name === 'footnote') countIn(node, pos + 1);
      else text += ' ';
    });
    words += count(text);
  };
  body.nodesBetween(from, to, (node, pos) => {
    if (node.isTextblock) countIn(node, pos + 1);
    return !node.isTextblock;
  });
  return words;
}

/** The words that are selected. A selection of table cells has several parts. */
export const countSelected = (selection: Selection): number =>
  selection.empty ? 0 : selection.ranges.reduce((sum, { $from, $to }) => sum + countWords($from.doc, $from.pos, $to.pos), 0);
