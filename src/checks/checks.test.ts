import { expect, test } from 'vitest';
import { cite, doc, equation, figure, footnote, h, math, n, p, ref, table } from '../schema/build';
import type { Language } from '../numbering/terms';
import { sampleBody } from '../schema/sample';
import { DEFAULT_SETTINGS } from '../schema/settings';
import { checkDocument } from './checks';

const check = (body: ReturnType<typeof doc>, bibliography = '', language: Language = 'en-GB') =>
  checkDocument({ body, settings: { ...DEFAULT_SETTINGS, language }, bibliography });
const title = n('title', null, 'T');
const kinds = (...args: Parameters<typeof check>) => check(...args).map(({ kind }) => kind);

test('a finished paper has nothing to check', () => {
  expect(check(doc(title, h(1, 'a', 'One'), p('See ', ref('f'), ' and ', ref('t'), '.', footnote('Fine.')), figure('f', 'pic', 'Plot'), table('t', 'Values', [['a'], ['b']]), equation('e', 'x^2')))).toEqual([]);
});

test('what would be wrong in print', () => {
  expect(kinds(doc(title, p('See ', ref('gone'))))).toEqual(['missing-reference']);
  expect(kinds(doc(title, p(cite('x'))))).toEqual(['missing-source']);
  expect(kinds(doc(title, p(cite('x'))), '@book{x, title={A}, author={B, C}, year={2000}}')).toEqual(['no-source-list']);
  expect(kinds(doc(title, p('See ', ref('f')), figure('f', '', '')))).toEqual(['no-picture', 'no-caption']);
  expect(kinds(doc(title, h(1, 'a'), p('x')))).toEqual(['empty-heading']);
  expect(kinds(doc(title, p(math('\\frac{a}'))))).toEqual(['formula']);
  expect(kinds(doc(n('title', null), p('x')))).toEqual(['no-title']);
});

test('a cited paper that was withdrawn', () => {
  const list = n('bibliography', null);
  expect(kinds(doc(title, p(cite('x')), list), '@article{x, title={RETRACTED: A study}, author={B, C}, year={1998}}')).toEqual(['retracted']);
});

test('what is worth a look', () => {
  expect(kinds(doc(title, p('x'), figure('f', 'pic', 'Plot')))).toEqual(['not-mentioned']);
  expect(kinds(doc(title, p('x')), '@book{x, title={A}, author={B, C}, year={2000}}')).toEqual(['not-cited']);
  expect(kinds(doc(title, h(1, 'a', 'One'), h(3, 'b', 'Two'), p('x')))).toEqual(['skipped-level']);
  expect(kinds(doc(title, p('TODO: measure again')))).toEqual(['unfinished']);
});

test('doubled words are found, but not where they are right', () => {
  const [issue] = check(doc(title, p('Look at the the result')));
  expect(issue).toMatchObject({ kind: 'doubled-word', text: expect.stringContaining('the the') as string });
  expect(issue!.to! - issue!.from!).toBe('the the'.length);
  expect(kinds(doc(title, p('He had had enough. I know that that is so. Bora Bora.')))).toEqual([]);
  expect(kinds(doc(title, p('the ', math('x'), ' the')))).toEqual([]);
});

test('numbers typed by hand are found in the document’s language', () => {
  const body = doc(title, p('As Figure 2 and Eq. (3) show, in Table 1'));
  expect(check(body).map(({ text }) => text)).toEqual([expect.stringContaining('“Figure 2”'), expect.stringContaining('“Eq. (3)”'), expect.stringContaining('“Table 1”')]);
  expect(kinds(doc(title, p('Siehe Abbildung 2')), '', 'de-DE')).toEqual(['typed-number']);
});

test('places are exact, also after formulas and in footnotes', () => {
  const body = doc(title, p('a', math('x'), 'b TODO', footnote('c TODO')));
  expect(check(body).map(({ from, to }) => body.textBetween(from!, to!))).toEqual(['TODO', 'TODO']);
});

test('LaTeX that nothing read, and where a lost reference stands', () => {
  const body = doc(n('title', null, 'T'), p('It was \\SI{28}{\\celsius} warm, as ', ref('gone'), ' shows'));
  const issues = checkDocument({ body, settings: DEFAULT_SETTINGS, bibliography: '' });
  expect(issues.map(({ text }) => text)).toEqual([expect.stringContaining('“\\SI{28}{\\celsius}”'), expect.stringContaining('warm, as … shows”')]);
});

test('the example has nothing to check, in any language', () => {
  for (const language of ['en-GB', 'de-DE', 'fr'] as const) expect(check(sampleBody(language), '', language)).toEqual([]);
});
