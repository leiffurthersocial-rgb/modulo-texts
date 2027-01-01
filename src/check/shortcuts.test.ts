import { expect, test } from 'vitest';
import { shortcutName } from './shortcuts';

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
