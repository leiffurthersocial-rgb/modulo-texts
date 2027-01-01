import type { Node } from 'prosemirror-model';
import { plainText, textParts, type TextPart } from '../schema/document';
import type { DocumentSettings } from '../schema/settings';
import { termsFor, type Language } from './terms';

export type LabelKind = 'heading' | 'equation' | 'figure' | 'table';

export interface Label {
  id: string;
  kind: LabelKind;
  /** Empty when the element is not numbered. */
  number: string;
  /** Heading text, caption, or LaTeX source: what a person would recognise it by. */
  text: string;
  /** The same, with formulas kept apart. */
  parts: TextPart[];
  /** Heading level, 0 for everything else. */
  level: number;
  pos: number;
}

export interface Numbering {
  labels: Map<string, Label>;
  /** Every heading, equation, figure and table in order, including any that have no id yet. */
  ordered: Label[];
  /** Footnote number by position. */
  footnotes: Map<number, number>;
}

const KINDS: Record<string, LabelKind> = {
  heading: 'heading', math_block: 'equation', figure: 'figure', table_figure: 'table',
};

/** Works out every number in the document. Numbers are never stored, so they can't go stale. */
export function computeNumbering(body: Node, settings: Pick<DocumentSettings, 'numberHeadings'>): Numbering {
  const ordered: Label[] = [];
  const footnotes = new Map<number, number>();
  const sections = [0, 0, 0];
  const counts = { equation: 0, figure: 0, table: 0 };

  body.descendants((node, pos) => {
    if (node.type.name === 'footnote') footnotes.set(pos, footnotes.size + 1);
    const kind = KINDS[node.type.name];
    if (!kind) return;
    let number = '';
    let level = 0;
    if (kind === 'heading') {
      level = node.attrs.level as number;
      // A skipped level counts as 1, so a document that starts with a level 2 heading reads 1.1, not 0.1.
      if (node.attrs.numbered) {
        for (let i = 0; i < level - 1; i++) sections[i] ||= 1;
        sections[level - 1]!++;
        sections.fill(0, level);
        if (settings.numberHeadings) number = sections.slice(0, level).join('.');
      }
    } else if (kind !== 'equation' || node.attrs.numbered) {
      number = String(++counts[kind]);
    }
    const source = kind === 'heading' ? node : node.firstChild;
    const text = source ? plainText(source) : String(node.attrs.latex);
    ordered.push({ id: (node.attrs.id as string | null) ?? '', kind, number, text, parts: source ? textParts(source) : [{ text, math: true }], level, pos });
  });

  return { ordered, footnotes, labels: new Map(ordered.filter((l) => l.id).map((l) => [l.id, l])) };
}

/** What a reference reads as, such as "Eq. (3)". Null when there is nothing to point at. */
export function referenceText(label: Label | undefined, form: 'full' | 'number', language: Language): string | null {
  if (!label) return null;
  const terms = termsFor(language);
  if (!label.number) {
    return label.kind === 'heading' && label.text ? terms.quotes[0] + label.text + terms.quotes[1] : null;
  }
  const number = label.kind === 'equation' ? `(${label.number})` : label.number;
  const name = label.kind === 'heading' ? terms.section : terms[label.kind];
  return form === 'number' ? number : `${name}\u00a0${number}`;
}
