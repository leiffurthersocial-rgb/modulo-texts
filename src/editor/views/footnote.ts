import { t } from '../../i18n';
import { chainCommands } from 'prosemirror-commands';
import { closeHistory, redo, undo } from 'prosemirror-history';
import { undoInputRule } from 'prosemirror-inputrules';
import { keymap } from 'prosemirror-keymap';
import type { Node } from 'prosemirror-model';
import { EditorState, Plugin, TextSelection, type Command, type Transaction } from 'prosemirror-state';
import { StepMap } from 'prosemirror-transform';
import { EditorView, type NodeView, type NodeViewConstructor } from 'prosemirror-view';
import { schema } from '../../schema/schema';
import { renderMath } from '../../math/render';
import type { Language } from '../../numbering/terms';
import { typingRules } from '../inputRules';
import { FORMAT_KEYS, systemUndo } from '../keymap';
import { suggest } from '../plugins/suggest';

/** What a footnote needs from the editor around it. */
export interface FootnoteContext {
  language: () => Language;
  referenceTo: (node: Node) => string;
  /** Called with the footnote's own editor when it opens, and with null when it closes. */
  onWriting: (view: EditorView | null) => void;
  onSelection: () => void;
  onKey: (event: KeyboardEvent) => boolean;
}

/** In a footnote, a formula is edited as the text it was typed as. Typing the last "$" finishes it again. */
function sourceOf(state: EditorState, pos: number): Transaction {
  const source = `$${state.doc.nodeAt(pos)!.attrs.latex}`;
  const tr = state.tr.replaceWith(pos, pos + 1, schema.text(source));
  return tr.setSelection(TextSelection.create(tr.doc, pos + source.length));
}
const formulaToSource: Command = (state, dispatch) => {
  const { empty, $from } = state.selection;
  if (!empty || $from.nodeBefore?.type !== schema.nodes.math_inline) return false;
  dispatch?.(sourceOf(state, $from.pos - 1));
  return true;
};

const placeholder = new Plugin({
  props: { attributes: (state): Record<string, string> => (state.doc.childCount ? {} : { 'data-placeholder': t('Write the note') }) },
});

/**
 * A footnote shows as its number. Selecting it opens a small editor below the line.
 * Follows the footnote example in the ProseMirror guide (MIT): edits in the small editor are passed on to
 * the document, so they share its undo history and autosave.
 */
class FootnoteView implements NodeView {
  readonly dom = document.createElement('span');
  private inner: EditorView | null = null;
  private panel: HTMLElement | null = null;

  constructor(private node: Node, private readonly outer: EditorView, private readonly getPos: () => number | undefined, private readonly context: FootnoteContext) {
    this.dom.className = 'footnote';
    this.dom.setAttribute('role', 'doc-noteref');
    this.dom.setAttribute('aria-label', `${t('Footnote')}: ${node.textContent || t('empty')}`);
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
    const reference = (node: Node) => {
      const dom = document.createElement('span');
      dom.textContent = this.context.referenceTo(node);
      return { dom };
    };
    this.inner = new EditorView(panel, {
      state: EditorState.create({
        doc: this.node,
        plugins: [
          typingRules(this.context.language),
          suggest(),
          keymap({
            'Mod-z': () => undo(this.outer.state, this.outer.dispatch),
            'Mod-Shift-z': () => redo(this.outer.state, this.outer.dispatch),
            'Mod-y': () => redo(this.outer.state, this.outer.dispatch),
            ...FORMAT_KEYS,
            Backspace: chainCommands(undoInputRule, formulaToSource, (state) => state.selection.empty && state.selection.from === 0 && this.remove()),
            Enter: leave,
            Escape: leave,
            Tab: leave,
          }),
          placeholder,
        ],
      }),
      attributes: { 'aria-label': t('Footnote'), role: 'textbox', autocapitalize: 'sentences', lang: this.context.language() },
      dispatchTransaction: (tr) => this.forward(tr),
      handleKeyDown: (_view, event) => !event.isComposing && this.context.onKey(event),
      nodeViews: {
        math_inline: (node, view, getPos) => {
          const dom = document.createElement('span');
          dom.className = 'math-inline';
          const { html, error } = renderMath(String(node.attrs.latex), false);
          if (error === null) dom.innerHTML = html;
          else dom.textContent = String(node.attrs.latex);
          dom.addEventListener('click', () => {
            const pos = getPos();
            if (pos === undefined) return;
            view.dispatch(sourceOf(view.state, pos));
            view.focus();
          });
          return { dom };
        },
        cross_ref: reference,
        citation: reference,
      },
      handleDOMEvents: {
        beforeinput: (_view, event) => systemUndo(event, this.outer),
        // Without this, the first tap would be taken for a tap on the footnote number.
        mousedown: () => {
          if (this.outer.hasFocus()) this.inner?.focus();
          return false;
        },
      },
    });
    this.context.onWriting(this.inner);
    // Keep the panel on the sheet, whichever side of the line the number is on.
    const sheet = this.outer.dom.getBoundingClientRect();
    const at = this.dom.getBoundingClientRect();
    panel.style.left = `${Math.min(0, sheet.right - at.left - panel.offsetWidth - 12)}px`;
    // As soon as the text has finished updating, and before the next key arrives.
    queueMicrotask(() => this.inner?.focus());
  }

  private remove(): boolean {
    const pos = this.getPos();
    if (pos === undefined) return true;
    const tr = this.outer.state.tr.delete(pos, pos + this.node.nodeSize);
    this.outer.dispatch(closeHistory(tr.setSelection(TextSelection.create(tr.doc, pos)).scrollIntoView()));
    this.outer.focus();
    return true;
  }

  private close(): void {
    const hadFocus = this.inner?.hasFocus();
    this.inner?.destroy();
    this.inner = null;
    this.context.onWriting(null);
    // For example when undo takes the footnote away. Writing goes on in the text.
    if (hadFocus) queueMicrotask(() => document.activeElement === document.body && !this.outer.isDestroyed && this.outer.focus());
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
    const ownStep = transactions.some((t) => Object.keys((t as unknown as { meta: object }).meta).some((key) => key.startsWith('closeHistory')));
    if (outer.docChanged) this.outer.dispatch(ownStep ? closeHistory(outer) : outer);
    else this.context.onSelection();
  }

  update(node: Node): boolean {
    if (!node.sameMarkup(this.node)) return false;
    this.node = node;
    this.dom.setAttribute('aria-label', `${t('Footnote')}: ${node.textContent || t('empty')}`);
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

export const footnoteView = (context: FootnoteContext): NodeViewConstructor => (node, view, getPos) => new FootnoteView(node, view, getPos, context);
