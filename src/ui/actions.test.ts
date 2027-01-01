import { expect, test } from 'vitest';
import { editorKeys } from '../editor/keymap';
import { ACTIONS, isShortcut, searchActions } from './actions';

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

test('every action has its own id', () => {
  const ids = ACTIONS.map((a) => a.id);
  expect(ids.filter((id, i) => ids.indexOf(id) !== i)).toEqual([]);
});

test('a shortcut only fires with exactly its own keys', () => {
  const press = (key: string, ...held: string[]) => ({ key, metaKey: held.includes('Meta'), ctrlKey: held.includes('Ctrl'), shiftKey: held.includes('Shift'), altKey: held.includes('Alt') });
  expect(isShortcut(press('e', 'Ctrl', 'Shift'), 'Mod-Shift-e', false)).toBe(true); // Caps Lock
  expect(isShortcut(press('E', 'Ctrl', 'Shift'), 'Mod-Shift-e', false)).toBe(true);
  expect(isShortcut(press('e', 'Meta', 'Shift'), 'Mod-Shift-e', true)).toBe(true);
  expect(isShortcut(press('/', 'Ctrl'), 'Mod-/', false)).toBe(true);
  expect(isShortcut(press('/', 'Ctrl', 'Shift'), 'Mod-/', false)).toBe(false); // Ctrl+Shift+7 on a German keyboard
  expect(isShortcut(press('p', 'Ctrl', 'Alt'), 'Mod-p', false)).toBe(false);
  expect(isShortcut(press('F6'), 'F6', false)).toBe(true);
});
