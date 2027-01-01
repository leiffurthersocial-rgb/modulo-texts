import { expect, test } from 'vitest';
import { editorKeys } from '../editor/keymap';
import { ACTIONS, searchActions } from './actions';

test('every shortcut is used once, and editor shortcuts really exist', () => {
  const keys = ACTIONS.flatMap((a) => (a.keys ? [a.keys] : []));
  expect(new Set(keys).size).toBe(keys.length);
  for (const { keys: own, command, id } of ACTIONS) if (own && command) expect([id, own in editorKeys]).toEqual([id, true]);
  for (const { keys: own, host, id } of ACTIONS) if (own && host) expect([id, own in editorKeys]).toEqual([id, false]);
});

test('search finds actions by name and by what people call them', () => {
  const first = (query: string) => searchActions(ACTIONS, query)[0]?.id;
  expect(first('tab')).toBe('table');
  expect(first('image')).toBe('figure');
  expect(first('h2')).toBe('heading2');
  expect(first('page br')).toBe('pagebreak');
  expect(searchActions(ACTIONS, 'zzz')).toEqual([]);
});
