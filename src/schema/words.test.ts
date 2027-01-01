import { expect, test } from 'vitest';
import { doc, equation, footnote, h, math, n, p, t } from './build';
import { plainText } from './document';
import { countWords } from './words';

test('counts words the way a person would', () => {
  expect(countWords(doc(h(1, null, 'Two words'), p('It’s a well-known 3.5 % – fact'), p()))).toBe(7);
  expect(countWords(doc(p('split', t('ted', 'bold'), ' word')))).toBe(2);
  expect(countWords(doc(p('a', n('hard_break', null), 'b')))).toBe(2);
});

test('an inline formula is one word, a display equation none', () => {
  expect(countWords(doc(p('let ', math('x + y = z'), ' be'), equation(null, 'a b c')))).toBe(3);
});

test('footnotes count, without sticking to the word before', () => {
  expect(countWords(doc(p('end.', footnote('Two words'), ' next')))).toBe(4);
});

test('can count part of a document', () => {
  const d = doc(p('one two three'), p('four'));
  expect(countWords(d, 5, 18)).toBe(3);
});

test('titles and captions are read without their footnotes', () => {
  expect(plainText(p('A', footnote('thanks'), ' title'))).toBe('A title');
});
