import type { Attrs, Mark, Node } from 'prosemirror-model';
import { schema } from './schema';

type Child = Node | string;

/** Short helpers for building documents in code (new documents, samples and tests). */
export function n(type: string, attrs: Attrs | null, ...children: Child[]): Node {
  return schema.node(type, attrs, children.map((c) => (typeof c === 'string' ? schema.text(c) : c)));
}
export const doc = (...children: Child[]) => n('doc', null, ...children);
export const p = (...children: Child[]) => n('paragraph', null, ...children);
export const h = (level: number, id: string | null, ...children: Child[]) => n('heading', { level, id }, ...children);
export const t = (text: string, ...marks: (string | Mark)[]) =>
  schema.text(text, marks.map((m) => (typeof m === 'string' ? schema.mark(m) : m)));
export const math = (latex: string) => n('math_inline', { latex });
export const equation = (id: string | null, latex: string, numbered = true) => n('math_block', { id, latex, numbered });
export const ref = (target: string, form = 'full') => n('cross_ref', { target, form });
export const footnote = (...children: Child[]) => n('footnote', null, ...children);
export const figure = (id: string | null, asset: string, caption: string) =>
  n('figure', { id, asset }, n('caption', null, ...(caption ? [caption] : [])));
export function table(id: string | null, caption: string, rows: string[][], headerRow = true): Node {
  const cells = rows.map((row, r) =>
    n('table_row', null, ...row.map((c) => n(headerRow && r === 0 ? 'table_header' : 'table_cell', null, p(...(c ? [c] : []))))),
  );
  return n('table_figure', { id }, n('caption', null, ...(caption ? [caption] : [])), n('table', null, ...cells));
}
export const cite = (key: string) => n('citation', { key });
