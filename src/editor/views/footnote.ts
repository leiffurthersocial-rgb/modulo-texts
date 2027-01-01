import { toggleMark } from 'prosemirror-commands';
import { redo, undo } from 'prosemirror-history';
import { keymap } from 'prosemirror-keymap';
import type { Node } from 'prosemirror-model';
import { EditorState, TextSelection, type Transaction } from 'prosemirror-state';
import { StepMap } from 'prosemirror-transform';
import { EditorView, type NodeView, type NodeViewConstructor } from 'prosemirror-view';
import { schema } from '../../schema/schema';
import { renderMath } from '../../math/render';

/**
 * A footnote shows as its number. Selecting it opens a small editor below the line.
 * Follows the footnote example in the ProseMirror guide (MIT): edits in the small editor are passed on to
 * the document, so they share its undo history and autosave.
 */
class FootnoteView implements NodeView {
  readonly dom = document.createElement('span');
  private inner: EditorView | null = null;
  private panel: HTMLElement | null = null;

  constructor(private node: Node, private readonly outer: EditorView, private readonly getPos: () => number | undefined) {
    this.dom.className = 'footnote';
  }

  selectNode(): void {
    this.dom.classList.add('is-selected');
    if (!this.inner && this.outer.editable) this.open();
  }

  deselectNode(): void {
    this.dom.classList.remove('is-selected');
    if (this.inner) this.close();
  }

  private open(): void {
    const panel = this.dom.appendChild(document.createElement('span'));
    panel.className = 'footnote-panel';
    this.panel = panel;
    const leave = () => {
      const pos = this.getPos();
      if (pos === undefined) return true;
      const { tr } = this.outer.state;
      this.outer.dispatch(tr.setSelection(TextSelection.create(tr.doc, pos + this.node.nodeSize)));
      this.outer.focus();
      return true;
    };
    this.inner = new EditorView(panel, {
      state: EditorState.create({
        doc: this.node,
        plugins: [
          keymap({
            'Mod-z': () => undo(this.outer.state, this.outer.dispatch),
            'Mod-Shift-z': () => redo(this.outer.state, this.outer.dispatch),
            'Mod-y': () => redo(this.outer.state, this.outer.dispatch),
            'Mod-b': toggleMark(schema.marks.bold!),
            'Mod-i': toggleMark(schema.marks.italic!),
            Enter: leave,
            Escape: leave,
            Tab: leave,
          }),
        ],
      }),
      attributes: { 'aria-label': 'Footnote', role: 'textbox', autocapitalize: 'sentences' },
      dispatchTransaction: (tr) => this.forward(tr),
      nodeViews: {
        math_inline: (node) => {
          const dom = document.createElement('span');
          const { html, error } = renderMath(String(node.attrs.latex), false);
          if (error === null) dom.innerHTML = html;
          else dom.textContent = String(node.attrs.latex);
          return { dom };
        },
      },
      handleDOMEvents: {
        // Without this, the first tap would be taken for a tap on the footnote number.
        mousedown: () => {
          if (this.outer.hasFocus()) this.inner?.focus();
          return false;
        },
      },
    });
    // Keep the panel on the sheet, whichever side of the line the number is on.
    const sheet = this.outer.dom.getBoundingClientRect();
    const at = this.dom.getBoundingClientRect();
    panel.style.left = `${Math.min(0, sheet.right - at.left - panel.offsetWidth - 12)}px`;
    requestAnimationFrame(() => this.inner?.focus());
  }

  private close(): void {
    this.inner?.destroy();
    this.inner = null;
    this.panel?.remove();
    this.panel = null;
  }

  private forward(tr: Transaction): void {
    const { state, transactions } = this.inner!.state.applyTransaction(tr);
    this.inner!.updateState(state);
    if (tr.getMeta('from-outside')) return;
    const outer = this.outer.state.tr;
    const offset = StepMap.offset(this.getPos()! + 1);
    for (const transaction of transactions) {
      for (const step of transaction.steps) outer.step(step.map(offset)!);
    }
    if (outer.docChanged) this.outer.dispatch(outer);
  }

  update(node: Node): boolean {
    if (!node.sameMarkup(this.node)) return false;
    this.node = node;
    if (this.inner) {
      const { state } = this.inner;
      const start = node.content.findDiffStart(state.doc.content);
      if (start !== null) {
        let { a: endA, b: endB } = node.content.findDiffEnd(state.doc.content)!;
        const overlap = start - Math.min(endA, endB);
        if (overlap > 0) {
          endA += overlap;
          endB += overlap;
        }
        this.inner.dispatch(state.tr.replace(start, endB, node.slice(start, endA)).setMeta('from-outside', true));
      }
    }
    return true;
  }

  destroy(): void {
    if (this.inner) this.close();
  }
  stopEvent(event: Event): boolean {
    return this.inner !== null && this.inner.dom.contains(event.target as globalThis.Node);
  }
  ignoreMutation(): boolean {
    return true;
  }
}

export const footnoteView: NodeViewConstructor = (node, view, getPos) => new FootnoteView(node, view, getPos);
