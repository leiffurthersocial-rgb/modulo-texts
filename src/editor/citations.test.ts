// @vitest-environment jsdom
import { EditorState, TextSelection } from 'prosemirror-state';
import { expect, test } from 'vitest';
import { doc, n, p } from '../schema/build';
import { DEFAULT_SETTINGS } from '../schema/settings';
import { insertCitation } from './insert';
import { sourceList } from './plugins/sourceList';
import { citationsIn, numbers, numbersKey } from './plugins/numbers';

const BIB = '@book{a, author = {Ada, A.}, title = {T}, year = {1950}}';

test('the first citation brings the list of sources, later ones don’t', () => {
  let state = EditorState.create({ doc: doc(p('text')), plugins: [sourceList()] });
  const cite = (key: string) => insertCitation(key)(state.apply(state.tr), (tr) => { state = state.apply(tr); });
  state = state.apply(state.tr.setSelection(TextSelection.create(state.doc, 5)));
  cite('a');
  expect(state.doc.children.map((node) => node.type.name)).toEqual(['paragraph', 'bibliography']);
  cite('b');
  expect(state.doc.childCount).toBe(2);
  expect(state.doc.firstChild!.children.map((node) => node.attrs.key)).toEqual([undefined, 'a', 'b']);
});

test('citations follow the sources and the style', () => {
  const context = { settings: { ...DEFAULT_SETTINGS }, bibliography: '' };
  let state = EditorState.create({ doc: doc(p('x', n('citation', { key: 'a' }))), plugins: [numbers(() => context)] });
  const text = () => citationsIn(state).texts.get(2);
  expect(text()).toBe('[a?]');
  context.bibliography = BIB;
  state = state.apply(state.tr.setMeta(numbersKey, true));
  expect(text()).toBe('[1]');
  context.settings = { ...DEFAULT_SETTINGS, citationStyle: 'author-year' };
  state = state.apply(state.tr.setMeta(numbersKey, true));
  expect(text()).toBe('(Ada, 1950)');
});

test('so does the first citation in a footnote, but a list that was deleted stays away', () => {
  let state = EditorState.create({ doc: doc(p('text', n('footnote', null, 'note'))), plugins: [sourceList()] });
  state = state.apply(state.tr.insert(8, n('citation', { key: 'a' })));
  expect(state.doc.firstChild!.child(1).children.map((node) => node.type.name)).toContain('citation');
  expect(state.doc.lastChild!.type.name).toBe('bibliography');
  state = state.apply(state.tr.delete(state.doc.content.size - 1, state.doc.content.size));
  state = state.apply(state.tr.insert(2, n('citation', { key: 'b' })));
  expect(state.doc.childCount).toBe(1);
});
