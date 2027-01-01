import { expect, test } from 'vitest';
import { shortcutName } from './shortcuts';

const key = (code: string, held: Partial<Record<'metaKey' | 'ctrlKey' | 'altKey' | 'shiftKey', boolean>> = {}) => ({
  code, metaKey: false, ctrlKey: false, altKey: false, shiftKey: false, ...held,
});

test('names a shortcut by its physical key', () => {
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
