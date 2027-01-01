import { t } from '../../i18n';
import type { Node } from 'prosemirror-model';
import { Plugin, PluginKey, type EditorState } from 'prosemirror-state';
import { Decoration, DecorationSet } from 'prosemirror-view';
import { citationsOf, type Citations } from '../../citations/citations';
import { computeNumbering, referenceText, type Numbering } from '../../numbering/numbering';
import { termsFor } from '../../numbering/terms';
import type { DocumentSettings } from '../../schema/settings';

interface NumbersState {
  numbering: Numbering;
  citations: Citations;
  decorations: DecorationSet;
}

export const numbersKey = new PluginKey<NumbersState>('numbers');
export const citationsIn = (state: EditorState): Citations => numbersKey.getState(state)!.citations;
export const numberingOf = (state: EditorState): Numbering => numbersKey.getState(state)!.numbering;

/** What the numbers depend on besides the text. */
export interface Context {
  settings: DocumentSettings;
  /** The sources, as BibTeX. */
  bibliography: string;
}

export const PLACEHOLDERS: Record<string, string> = {
  title: 'Title',
  subtitle: 'Subtitle',
  authors: 'Authors',
  affiliation: 'Affiliation',
  heading: 'Heading',
  caption: 'Write a caption',
};

function compute(doc: Node, { settings, bibliography }: Context): NumbersState {
  const citations = citationsOf({ body: doc, settings, bibliography });
  const numbering = computeNumbering(doc, settings);
  const terms = termsFor(settings.language);
  const decorations: Decoration[] = [];
  const mark = (pos: number, node: Node, attrs: Record<string, string>, spec?: object) =>
    decorations.push(Decoration.node(pos, pos + node.nodeSize, attrs, spec));

  for (const { pos, kind, number } of numbering.ordered) {
    const node = doc.nodeAt(pos)!;
    if (kind === 'heading') {
      if (number) mark(pos, node, { 'data-number': number });
    } else if (kind === 'equation') {
      if (number) mark(pos, node, { 'data-number': `(${number})` });
    } else {
      mark(pos + 1, node.firstChild!, { 'data-number': `${kind === 'table' ? terms.table : terms.figure} ${number}` });
    }
  }
  for (const [pos, number] of numbering.footnotes) {
    const joined = doc.resolve(pos).nodeBefore?.type.name === 'footnote';
    mark(pos, doc.nodeAt(pos)!, { 'data-number': `${joined ? ',' : ''}${number}` });
  }

  const textBlocks = doc.childCount;
  doc.descendants((node, pos, parent) => {
    const name = node.type.name;
    if (name === 'cross_ref') {
      const label = numbering.labels.get(String(node.attrs.target));
      const text = referenceText(label, node.attrs.form as 'full' | 'number', settings.language);
      mark(pos, node, text === null ? { 'data-text': label ? t('no number') : t('missing reference'), class: 'is-missing' } : { 'data-text': text });
    } else if (name === 'citation') {
      mark(pos, node, { 'data-text': citations.texts.get(pos)!, ...(citations.missing.has(String(node.attrs.key)) ? { class: 'is-missing' } : {}) });
    } else if (name === 'bibliography') {
      mark(pos, node, {}, { title: terms.bibliography, sources: citations.sources });
    } else if (name === 'toc') {
      const entries = numbering.ordered.filter((label) => label.kind === 'heading' && label.text);
      mark(pos, node, {}, { title: terms.contents, entries });
    } else if (name === 'abstract') {
      mark(pos, node, { 'data-label': terms.abstract });
    }
    if (node.isTextblock && node.childCount === 0) {
      const first = parent === doc && textBlocks <= 2 && name === 'paragraph';
      const hint = parent?.type.name === 'abstract' && parent.childCount === 1 ? 'Write a summary' : first ? 'Start writing, or press / to insert something' : PLACEHOLDERS[name];
      if (hint) mark(pos, node, { 'data-placeholder': t(hint) });
    }
    return !node.isTextblock || node.childCount > 0;
  });
  return { numbering, citations, decorations: DecorationSet.create(doc, decorations) };
}

/** Shows numbers, reference texts and placeholders. They are drawn over the document, never stored in it. */
export const numbers = (context: () => Context) =>
  new Plugin<NumbersState>({
    key: numbersKey,
    state: {
      init: (_config, state) => compute(state.doc, context()),
      apply: (tr, value) => (tr.docChanged || tr.getMeta(numbersKey) ? compute(tr.doc, context()) : value),
    },
    props: { decorations: (state) => numbersKey.getState(state)!.decorations },
  });
