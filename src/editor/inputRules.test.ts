import { undoInputRule } from 'prosemirror-inputrules';
import { EditorState, TextSelection } from 'prosemirror-state';
import { describe, expect, test } from 'vitest';
import { doc, h, math, n, p, t } from '../schema/build';
import { typingRules } from './inputRules';
import { mathField, mathFieldKey } from './mathField';
import { run, type } from './testing';

const empty = () => {
  const d = doc(p());
  return EditorState.create({ doc: d, plugins: [typingRules(() => 'en-GB'), mathField()], selection: TextSelection.create(d, 1) });
};
const li = (...c: Parameters<typeof p>) => n('list_item', null, p(...c));

test('improving quotes and dashes can be switched off, and nothing else with it', () => {
  const d = doc(p());
  const plain = EditorState.create({ doc: d, plugins: [typingRules(() => 'en-GB', () => false), mathField()], selection: TextSelection.create(d, 1) });
  expect(type(plain, '"a" it\'s 1--2 **b**').doc.eq(doc(p('"a" it\'s 1--2 ', t('b', 'bold'))))).toBe(true);
});

describe('typing shortcuts', () => {
  test.each([
    ['# A', doc(h(1, null, 'A'))],
    ['### A', doc(h(3, null, 'A'))],
    ['- a', doc(n('bullet_list', null, li('a')))],
    ['* a', doc(n('bullet_list', null, li('a')))],
    ['3. a', doc(n('ordered_list', { start: 3 }, li('a')))],
    ['> a', doc(n('quote', null, p('a')))],
    ['``` a', doc(n('code_block', null, 'a'))],
    ['a **b** c', doc(p('a ', t('b', 'bold'), ' c'))],
    ['a *b* c', doc(p('a ', t('b', 'italic'), ' c'))],
    ['a _b_ c', doc(p('a ', t('b', 'italic'), ' c'))],
    ['a `b` c', doc(p('a ', t('b', 'code'), ' c'))],
    ['a $x^2$ c', doc(p('a ', math('x^2'), ' c'))],
    ['"a" it\'s', doc(p('“a” it’s'))],
    ['1--2', doc(p('1–2'))],
    ['1---2', doc(p('1—2'))],
    ["$f'(x)$", doc(p(math("f'(x)")))],
    ['`a--"b"`', doc(p(t('a--"b"', 'code')))],
  ])('%s', (typed, expected) => {
    expect(type(empty(), typed).doc.toString()).toBe(expected.toString());
  });

  test('$$ and a space start a display equation', () => {
    const s = type(empty(), '$$ ');
    expect(s.doc.firstChild!.type.name).toBe('math_block');
    expect(mathFieldKey.getState(s)).toMatchObject({ pos: 0 });
  });

  test.each(['it costs $5 and $6', 'a snake_case_name', '2 * 3 * 4', '# '.trim() + 'tag', 'a $ b$'])('"%s" stays as typed', (text) => {
    expect(type(empty(), text).doc.textContent).toBe(text);
  });

  test('nothing is replaced inside code', () => {
    expect(type(type(empty(), '``` '), 'a "b" -- **c** $x$').doc.textContent).toBe('a "b" -- **c** $x$');
  });

  test('one undo gives back exactly what was typed', () => {
    expect(run(type(empty(), 'a **b**'), undoInputRule).doc.textContent).toBe('a **b**');
  });
});

describe('in other languages', () => {
  const inLanguage = (language: 'fr' | 'de-DE') => {
    const d = doc(p());
    return EditorState.create({ doc: d, plugins: [typingRules(() => language), mathField()], selection: TextSelection.create(d, 1) });
  };
  test.each([
    ['l\'"autre" mot', 'l’«\u00a0autre\u00a0» mot'],
    ['qu\'"il" dit', 'qu’«\u00a0il\u00a0» dit'],
    ['oui ; non ? 46 % : fin', 'oui\u00a0; non\u00a0? 46\u00a0%\u00a0: fin'],
    ['a :) b', 'a\u00a0:) b'],
  ])('French: %s', (typed, text) => expect(type(inLanguage('fr'), typed).doc.textContent).toBe(text));
  test('German: a percent sign stays with its number', () => expect(type(inLanguage('de-DE'), '46 % ; x').doc.textContent).toBe('46\u00a0% ; x'));
  test('emphasis after an apostrophe', () => {
    expect(type(inLanguage('fr'), 'd\'*Arabidopsis* et l\'**mot**').doc.eq(doc(p('d’', t('Arabidopsis', 'italic'), ' et l’', t('mot', 'bold'))))).toBe(true);
  });
});

test('"# " in an abstract starts the first section', () => {
  const at = (d: ReturnType<typeof doc>, pos: number) => EditorState.create({ doc: d, plugins: [typingRules(() => 'en-GB'), mathField()], selection: TextSelection.create(d, pos) });
  const second = at(doc(n('abstract', null, p('One.'), p()), p('x')), 8);
  expect(type(second, '# In').doc.toString()).toBe('doc(abstract(paragraph("One.")), heading("In"), paragraph("x"))');
  const only = at(doc(n('abstract', null, p()), p('x')), 2);
  expect(type(only, '# In').doc.toString()).toBe('doc(heading("In"), paragraph("x"))');
});
