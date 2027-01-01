import { closeHistory } from 'prosemirror-history';
import type { Node } from 'prosemirror-model';
import type { EditorState, Transaction } from 'prosemirror-state';
import { Step, StepMap, StepResult } from 'prosemirror-transform';
import { termsFor } from '../numbering/terms';
import { normalizeSettings, type DocumentSettings } from '../schema/settings';

/**
 * A change of the document's settings, in the same history as the text. Without it, undo right after a new look
 * would take back the last words instead. The text itself stays as it is.
 */
export class SettingsStep extends Step {
  constructor(readonly before: DocumentSettings, readonly after: DocumentSettings) {
    super();
  }
  override apply(doc: Node) { return StepResult.ok(doc); }
  override getMap() { return StepMap.empty; }
  override invert() { return new SettingsStep(this.after, this.before); }
  override map() { return this; }
  override toJSON() { return { stepType: 'modulo-settings', before: this.before, after: this.after }; }
  static override fromJSON(_schema: unknown, { before, after }: { before: unknown; after: unknown }): SettingsStep {
    return new SettingsStep(normalizeSettings(before), normalizeSettings(after));
  }
}
Step.jsonID('modulo-settings', SettingsStep);

/** The settings once a change is made, or null if it has none. */
export const settingsAfter = (tr: Transaction): DocumentSettings | null =>
  tr.steps.findLast((step) => step instanceof SettingsStep)?.after ?? null;

/** Where quotation marks open and close. Alone, a sign can be one of another language, an apostrophe or an inch. */
function pairs(text: string, [open, close]: readonly [string, string]): [number, number][] {
  const found: [number, number][] = [];
  let start = -1;
  for (let i = 0; i < text.length; i++) {
    const isInside = (at: number) => /[\p{L}\p{N}]/u.test(text[at - 1] ?? '') && /[\p{L}\p{N}]/u.test(text[at + 1] ?? '');
    if (text.startsWith(open, i) && !isInside(i)) start = i;
    else if (start >= 0 && text.startsWith(close, i) && !isInside(i)) {
      found.push([start, i]);
      start = -1;
    }
  }
  return found;
}

export function changeSettings(state: EditorState, before: DocumentSettings, after: DocumentSettings): Transaction {
  const tr = closeHistory(state.tr);
  const [from, to] = [termsFor(before.language), termsFor(after.language)];
  if (before.language !== after.language) {
    const places: { at: number; length: number; text: string }[] = [];
    state.doc.descendants((block, pos) => {
      if (!block.isTextblock) return true;
      if (block.type.spec.code) return false;
      // One letter for each position, so that quotation marks around something in bold are a pair as well.
      let text = '';
      block.forEach((node) => void (text += node.isText && !node.marks.some((mark) => mark.type.name === 'code') ? node.text : '\uFFFC'.repeat(node.nodeSize)));
      for (const [signs, others] of [[from.quotes, to.quotes], [from.single, to.single]] as const) {
        for (const [start, end] of pairs(text, signs)) {
          places.push({ at: pos + 1 + start, length: signs[0].length, text: others[0] }, { at: pos + 1 + end, length: signs[1].length, text: others[1] });
        }
      }
      return true;
    });
    for (const { at, length, text } of places.sort((a, b) => b.at - a.at)) tr.replaceWith(at, at + length, state.schema.text(text, tr.doc.resolve(at + 1).marks()));
  }
  return tr.step(new SettingsStep(before, after));
}
