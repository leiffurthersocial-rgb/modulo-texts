import { Plugin } from 'prosemirror-state';
import { Decoration, DecorationSet } from 'prosemirror-view';

/**
 * Marks the blocks the selection starts and ends in. The style sheet lets the browser skip drawing other blocks,
 * which keeps long documents fast. The one with the cursor must never be skipped: in a block that has just been
 * made and isn't drawn yet, Chrome puts the cursor before the typed letter instead of after it.
 */
export const currentBlock = () =>
  new Plugin({
    props: {
      decorations({ doc, selection: { $from, $to } }) {
        const starts = new Set([$from, $to].filter(($pos) => $pos.depth > 0).map(($pos) => $pos.before(1)));
        return DecorationSet.create(doc, [...starts].map((pos) => Decoration.node(pos, pos + doc.nodeAt(pos)!.nodeSize, { class: 'is-current' })));
      },
    },
  });
