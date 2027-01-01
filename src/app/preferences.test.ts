import { expect, test } from 'vitest';
import { readPreferences } from './preferences';

test('preferences survive damage, and the old zoom is taken over', () => {
  const usual = { appearance: 'auto', appLanguage: 'en', zoom: 1.2, spelling: true, typography: true, usual: {} };
  for (const stored of [null, 'x', '[]', 'null', '{"zoom":99,"appearance":"pink"}']) expect(readPreferences(stored)).toEqual(usual);
  expect(readPreferences(null, '1.5').zoom).toBe(1.5);
  expect(readPreferences('{"zoom":1,"typography":false}', '1.5')).toEqual({ ...usual, zoom: 1, typography: false });
  expect(readPreferences('{"usual":{"language":"de-CH","paper":"x"}}').usual).toEqual({ language: 'de-DE' });
  expect(readPreferences('{"usual":{},"zoom":1}').usual).toEqual({});
  expect(readPreferences('{"usual":{"citationStyle":"author-year"}}').usual).toEqual({ citationStyle: 'author-year' });
  expect(readPreferences('{"appLanguage":"fr"}').appLanguage).toBe('fr');
  expect(readPreferences('{"appLanguage":"toString"}').appLanguage).toBe('en');
});
