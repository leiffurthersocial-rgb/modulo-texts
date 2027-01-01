import { describe, expect, test } from 'vitest';
import { doc, equation, figure, footnote, h, n, p, ref, table } from '../schema/build';
import { DEFAULT_SETTINGS } from '../schema/settings';
import { computeNumbering, referenceText } from './numbering';
import type { Language } from './terms';

const settings = { ...DEFAULT_SETTINGS, numberHeadings: true };
const number = (d: ReturnType<typeof doc>, id: string, s = settings) => computeNumbering(d, s).labels.get(id)?.number;

describe('numbering', () => {
  test('headings count within their parent', () => {
    const d = doc(h(1, 'a', 'A'), h(2, 'b', 'B'), h(2, 'c', 'C'), h(3, 'd', 'D'), h(1, 'e', 'E'), h(2, 'f', 'F'));
    expect(['a', 'b', 'c', 'd', 'e', 'f'].map((id) => number(d, id))).toEqual(['1', '1.1', '1.2', '1.2.1', '2', '2.1']);
  });

  test('a document that starts at level 2 does not count from zero', () => {
    expect(number(doc(h(2, 'a', 'A'), h(2, 'b', 'B')), 'b')).toBe('1.2');
  });

  test('headings have no numbers when the setting is off', () => {
    expect(number(doc(h(1, 'a', 'A')), 'a', { ...settings, numberHeadings: false })).toBe('');
  });

  test('equations, figures and tables count separately and skip unnumbered equations', () => {
    const d = doc(equation('e1', 'x'), equation('e2', 'y', false), equation('e3', 'z'), figure('f1', '', ''), table('t1', '', [['a']]), figure('f2', '', ''));
    expect(['e1', 'e2', 'e3', 'f1', 't1', 'f2'].map((id) => number(d, id))).toEqual(['1', '', '2', '1', '1', '2']);
  });

  test('footnotes count through the whole document, captions included', () => {
    const d = doc(p('a', footnote('1')), n('figure', { id: 'f' }, n('caption', null, 'c', footnote('2'))), p(footnote('3')));
    expect([...computeNumbering(d, settings).footnotes.values()]).toEqual([1, 2, 3]);
  });

  test('numbers follow when something is inserted before', () => {
    expect(number(doc(equation('e', 'x')), 'e')).toBe('1');
    expect(number(doc(equation('new', 'n'), equation('e', 'x')), 'e')).toBe('2');
  });
});

describe('reference text', () => {
  const d = doc(h(1, 'h', 'Intro'), equation('e', 'x'), equation('u', 'x', false), figure('f', '', ''), table('t', '', [['a']]), p(ref('e')));
  const text = (id: string, form: 'full' | 'number' = 'full', language: Language = 'en-GB', s = settings) =>
    referenceText(computeNumbering(d, s).labels.get(id), form, language);

  test('names the kind of thing', () => {
    expect(['h', 'e', 'f', 't'].map((id) => text(id))).toEqual(['Section 1', 'Eq. (1)', 'Figure 1', 'Table 1'].map(nbsp));
  });

  test('can show only the number', () => {
    expect(['h', 'e', 'f'].map((id) => text(id, 'number'))).toEqual(['1', '(1)', '1']);
  });

  test('speaks the language of the document', () => {
    expect(text('e', 'full', 'de-CH')).toBe(nbsp('Gl. (1)'));
    expect(text('f', 'full', 'fr')).toBe(nbsp('Figure 1'));
  });

  test('uses the heading text when headings are not numbered', () => {
    expect(text('h', 'full', 'en-GB', { ...settings, numberHeadings: false })).toBe('“Intro”');
  });

  test('a missing or unnumbered target gives no text', () => {
    expect(text('gone')).toBeNull();
    expect(text('u')).toBeNull();
  });
});

const nbsp = (s: string) => s.replace(' ', '\u00a0');
