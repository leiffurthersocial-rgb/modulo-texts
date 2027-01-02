import { expect, test } from 'vitest';
import { ACTIONS } from '../ui/actions';
import { shortcutName, TESTED } from './shortcuts';

const key = (code: string, held: Partial<Record<'metaKey' | 'ctrlKey' | 'altKey' | 'shiftKey', boolean>> = {}) => ({
  code, key: '', metaKey: false, ctrlKey: false, altKey: false, shiftKey: false, ...held,
});

test('a letter counts by what it says, not by where it is', () => {
  // On German and Swiss keyboards Z is where Y is on American ones.
  expect(shortcutName({ ...key('KeyY', { metaKey: true }), key: 'z' })).toBe('Cmd+Z');
  expect(shortcutName({ ...key('KeyY', { metaKey: true, shiftKey: true }), key: 'Z' })).toBe('Cmd+Shift+Z');
  expect(shortcutName({ ...key('Slash', { metaKey: true }), key: '-' })).toBe('Cmd+-');
  expect(shortcutName({ ...key('Digit7', { metaKey: true, shiftKey: true }), key: '/' })).toBe('Cmd+Shift+7');
  expect(shortcutName({ ...key('KeyK', { metaKey: true, altKey: true }), key: '˚' })).toBe('Cmd+Option+K');
});

test('names a shortcut by its physical key where the letter is unknown', () => {
  expect(shortcutName(key('KeyK', { metaKey: true }))).toBe('Cmd+K');
  expect(shortcutName(key('Digit1', { metaKey: true, altKey: true }))).toBe('Cmd+Option+1');
  expect(shortcutName(key('Slash', { metaKey: true }))).toBe('Cmd+/');
});

test('lists modifiers in a fixed order', () => {
  expect(shortcutName(key('KeyZ', { shiftKey: true, metaKey: true }))).toBe('Cmd+Shift+Z');
});

test('ignores plain typing and lone modifiers', () => {
  expect(shortcutName(key('KeyA'))).toBeNull();
  expect(shortcutName(key('KeyA', { shiftKey: true }))).toBeNull();
  expect(shortcutName(key('MetaLeft', { metaKey: true }))).toBeNull();
});

test('the check page asks for every shortcut the app shows', () => {
  for (const name of ['Cmd+Z', 'Cmd+Shift+Z', 'Cmd+Enter', 'Cmd+K', 'Cmd+Option+S', 'Cmd+Option+5', 'Cmd+Option+ArrowUp', 'Cmd+Shift+7']) expect(TESTED).toContain(name);
  // Cmd+Enter is the one without a name in the app. F6 has no modifier, and Cmd+\\ can't be pressed on every keyboard. Its action is in the menu too.
  expect(TESTED.length).toBe(ACTIONS.filter(({ id, keys }) => keys && id !== 'toolbar' && id !== 'clear').length + 1);
  expect(new Set(TESTED).size).toBe(TESTED.length);
});
