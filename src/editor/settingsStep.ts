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

export function changeSettings(state: EditorState, before: DocumentSettings, after: DocumentSettings): Transaction {
  const tr = closeHistory(state.tr);
  const [from, to] = [termsFor(before.language).quotes, termsFor(after.language).quotes];
  if (from[0] !== to[0] || from[1] !== to[1]) {
    const places: { at: number; length: number; text: string }[] = [];
    state.doc.descendants((node, pos, parent) => {
      if (!node.isText || parent?.type.spec.code || node.marks.some((mark) => mark.type.name === 'code')) return;
      for (const [i, sign] of from.entries()) {
        for (let at = node.text!.indexOf(sign); at >= 0; at = node.text!.indexOf(sign, at + sign.length)) places.push({ at: pos + at, length: sign.length, text: to[i]! });
      }
    });
    for (const { at, length, text } of places.sort((a, b) => b.at - a.at)) tr.insertText(text, at, at + length);
  }
  return tr.step(new SettingsStep(before, after));
}
