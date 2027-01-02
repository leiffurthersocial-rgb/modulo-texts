import { EditorState, TextSelection } from 'prosemirror-state';
import { history, undo } from 'prosemirror-history';
import { expect, test } from 'vitest';
import { doc, footnote, h, math, n, p, t, table } from '../schema/build';
import { find, findKey, finder, replaceAllFound, replaceFound, stepTo } from './find';
import { run } from './testing';

const open = (body: ReturnType<typeof doc>, query: string, exact = false, cursor = 1) =>
  run(EditorState.create({ doc: body, plugins: [finder(), history()], selection: TextSelection.create(body, cursor) }), find(query, exact));
const found = (state: EditorState) => {
  const { matches, at } = findKey.getState(state)!;
  return { at, texts: matches.map(({ from, to }) => state.doc.textBetween(from, to)) };
};

test('finds words wherever they stand, whatever their capitals', () => {
  const body = doc(h(1, 'a', 'Heat'), p('The h', t('eat', 'bold'), ' and ', math('heat'), footnote('more heat')), table('t', 'Heat loss', [['heat'], ['x']]), n('code_block', null, 'heat()'));
  expect(found(open(body, 'heat')).texts).toEqual(['Heat', 'heat', 'heat', 'Heat', 'heat', 'heat']);
  expect(found(open(body, 'heat', true)).texts).toHaveLength(4);
  expect(found(open(body, '(')).texts).toEqual(['(']);
  expect(found(open(body, '')).texts).toEqual([]);
});

test('signs of print are found with those of the keyboard', () => {
  expect(found(open(doc(p('l’eau\u00a0: “so”')), 'l\'eau : "so"')).texts).toHaveLength(1);
});

test('starts at the cursor and goes round', () => {
  const body = doc(p('a b a b a'));
  let state = open(body, 'a', false, 3);
  expect(found(state).at).toBe(1);
  state = run(run(state, stepTo(1)), stepTo(1));
  expect(found(state).at).toBe(0);
  expect(found(run(state, stepTo(-1))).at).toBe(2);
});

test('replaces one and goes on, keeping how it looked', () => {
  const state = run(open(doc(p('a ', t('a', 'bold'), ' a')), 'a', false, 3), replaceFound('aa'));
  expect(state.doc.eq(doc(p('a ', t('aa', 'bold'), ' a')))).toBe(true);
  expect(found(state)).toEqual({ at: 3, texts: ['a', 'a', 'a', 'a'] });
});

test('replaces all in one step that can be undone', () => {
  const body = doc(p('a b a', footnote('a')), p('a'));
  const state = run(open(body, 'a'), replaceAllFound(''));
  expect(state.doc.eq(doc(p(' b ', footnote()), p()))).toBe(true);
  expect(run(state, undo).doc.eq(body)).toBe(true);
});

test('follows when the text changes', () => {
  const state = open(doc(p('a b a')), 'a', false, 3);
  expect(found(state.apply(state.tr.insertText('a ', 1)))).toEqual({ at: 2, texts: ['a', 'a', 'a'] });
});
