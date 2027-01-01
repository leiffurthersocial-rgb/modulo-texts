import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, test } from 'vitest';
import { STYLES } from '../editor/commands';
import { PLACEHOLDERS } from '../editor/plugins/numbers';
import { SYMBOLS } from '../math/symbols';
import { CITATION_STYLES, FORMATS, MARGINS, PARAGRAPHS } from '../schema/settings';
import { ACTIONS, actionById, keysOf, searchActions } from '../ui/actions';
import { TUTORIALS } from '../ui/tutorials';
import { counted, deviceLanguage, setAppLanguage, t } from './index';
import { de } from './de';
import { fr } from './fr';

const sources = (folder: string): string[] => readdirSync(folder, { withFileTypes: true }).flatMap((entry) =>
  entry.isDirectory() ? (entry.name === 'check' ? [] : sources(join(folder, entry.name))) : /\.tsx?$/.test(entry.name) && !/\.test\.|^(sample|build)\.ts$/.test(entry.name) ? [join(folder, entry.name)] : []);

/** Every English text in the code that is shown in the language of the app. */
function used(): Set<string> {
  const found = new Set<string>();
  const text = `'((?:[^'\\\\]|\\\\.)*)'`;
  for (const file of sources(join(import.meta.dirname, '..'))) {
    const code = readFileSync(file, 'utf8');
    const add = (value: string | undefined) => value && found.add(value.replace(/\\(.)/g, '$1'));
    for (const [, one] of code.matchAll(new RegExp(`\\bt\\(\\s*${text}`, 'g'))) add(one);
    for (const [, one, two] of code.matchAll(new RegExp(`\\bcounted\\([^,]+,\\s*${text},\\s*${text}`, 'g'))) { add(one); add(two); }
    for (const [, one, two] of code.matchAll(new RegExp(`\\bt\\(\\w+ \\? ${text} : ${text}`, 'g'))) { add(one); add(two); }
  }
  for (const { name, group } of ACTIONS) { found.add(name); found.add(group); }
  for (const record of [STYLES, PLACEHOLDERS, CITATION_STYLES, PARAGRAPHS]) for (const name of Object.values(record)) found.add(name);
  for (const { name } of Object.values(MARGINS)) found.add(name);
  for (const { name, about } of Object.values(FORMATS)) for (const each of [name, about, `New ${name.toLowerCase()}`]) found.add(each);
  for (const { label, items } of SYMBOLS) { found.add(label); if (label !== 'Greek') for (const { name } of items) found.add(name); }
  for (const name of ['Write a summary', 'Start writing, or press / to insert something', 'Saved', 'Saving', 'Not saved', 'Look', 'Page', 'Writing', 'Tutorials', 'Small', 'Medium', 'New paragraphs', 'Full width', 'Replace', 'Describe', 'Choose a picture', 'Article', 'Book', 'Website', 'Journal', 'Publisher', 'Address', 'Authors', 'Title', 'Year', 'Volume', 'Pages', 'The document could not be typeset.']) found.add(name);
  found.delete('=');
  return found;
}

afterEach(() => setAppLanguage('en'));

const gaps = (text: string) => [...new Set(text.match(/\{\w+\}/g) ?? [])].sort();
describe.each([['German', de], ['French', fr]])('%s', (_name, words) => {
  const all = used();
  test('has every text, and none too many', () => {
    expect([...all].filter((text) => !Object.hasOwn(words, text))).toEqual([]);
    expect(Object.keys(words).filter((text) => !text.startsWith('search: ') && !all.has(text))).toEqual([]);
  });
  test.skipIf(!process.env.LIST)('list', () => writeFileSync(process.env.LIST!, JSON.stringify([...all].filter((text) => !Object.hasOwn(words, text)), null, 1)));
  test('keeps the gaps, the signs and the bold words', () => {
    for (const [text, own] of Object.entries(words)) {
      if (!text.startsWith('search: ')) expect([text, gaps(own)]).toEqual([text, gaps(text)]);
      expect([text, own.split('**').length]).toEqual([text, text.split('**').length]);
    }
  });
});

test('the tutorials cover the same topics in every language', () => {
  const all = used();
  const kinds = (text: string) => text.match(/\{\{.+?\}\}/g) ?? [];
  for (const topics of Object.values(TUTORIALS)) {
    expect(topics.length).toBe(TUTORIALS.en.length);
    topics.forEach(([title, text], i) => {
      expect([title, kinds(text).sort()]).toEqual([title, kinds(TUTORIALS.en[i]![1]).sort()]);
      for (const key of kinds(text)) if (!/^\{\{[A-Z]/.test(key)) expect(keysOf(actionById(key.slice(2, -2))), key).not.toEqual([]);
      for (const [, name] of text.matchAll(/\[\[(.+?)\]\]/g)) expect(all.has(name!), name).toBe(true);
      expect(text.split('**').length % 2).toBe(1);
    });
  }
});

test('actions are found in the language of the app and in English', () => {
  setAppLanguage('de');
  const first = (query: string) => searchActions(ACTIONS, query)[0]?.id;
  expect(ACTIONS.find(({ id }) => id === 'bold')!.name).toBe('Fett');
  expect(first('fett')).toBe('bold');
  expect(first('bold')).toBe('bold');
  expect(first('fußnote')).toBe('footnote');
  setAppLanguage('fr');
  expect(first('gras')).toBe('bold');
});

test('numbers and gaps', () => {
  setAppLanguage('de');
  expect(counted(1200, '{n} word', '{n} words')).toBe('1.200 Wörter');
  expect(t('Nobody translated {this}', { this: 'x' })).toBe('Nobody translated x');
  expect(deviceLanguage(['it-CH', 'de-CH', 'en'])).toBe('de');
  expect(deviceLanguage(['ja'])).toBe('en');
});
