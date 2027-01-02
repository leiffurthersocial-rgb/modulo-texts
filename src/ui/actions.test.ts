import { expect, test } from 'vitest';
import { setAppLanguage } from '../i18n';
import { editorKeys } from '../editor/keymap';
import { ACTIONS, actionById, isShortcut, keysOf, searchActions } from './actions';

test('every shortcut is used once, and editor shortcuts really exist', () => {
  const keys = ACTIONS.flatMap(keysOf);
  expect(new Set(keys).size).toBe(keys.length);
  for (const action of ACTIONS) for (const own of keysOf(action)) expect([own, own in editorKeys]).toEqual([own, !!action.command]);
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

test('with Option held, the key counts and not the special character it types', () => {
  const press = { key: '˚', code: 'KeyK', metaKey: true, ctrlKey: false, shiftKey: false, altKey: true };
  expect(isShortcut(press, 'Mod-Alt-k', true)).toBe(true);
  expect(isShortcut(press, 'Mod-k', true)).toBe(false);
});

test('what iPadOS or a German keyboard keeps for itself has a second shortcut', () => {
  // Cmd+Option+F never arrived on a real iPad either.
  const unsafe = /^Mod-(Shift-m|Alt-f|[^a-z0-9]|Shift-[^a-z0-9])$/;
  // Clearing formatting is in the menu and the palette.
  for (const action of ACTIONS) if (action.id !== 'clear' && keysOf(action).length) expect([action.id, keysOf(action).some((keys) => !unsafe.test(keys))]).toEqual([action.id, true]);
  expect(keysOf(actionById('equation'))).toContain('Mod-Alt-4');
  expect(keysOf(actionById('footnote'))[0]).toBe('Mod-Alt-5');
});

test('a search doesn’t need accents, and ß is the same as ss', () => {
  const first = (query: string) => searchActions(ACTIONS, query).map(({ id }) => id);
  setAppLanguage('fr');
  expect(first('resume')).toContain('abstract');
  expect(first('matieres')).toContain('toc');
  expect(first('legende')).toContain('figure');
  expect(first('interligne')).toContain('settings');
  expect(first('supprimer le tableau')).toContain('table-delete');
  setAppLanguage('de');
  for (const query of ['fuss', 'fus', 'fuß', 'FUSSNOTE']) expect(first(query)).toContain('footnote');
  setAppLanguage('en');
});
