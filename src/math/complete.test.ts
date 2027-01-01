import { expect, test } from 'vitest';
import { applyCompletion, completions } from './complete';
import { renderMath } from './render';
import { COMMANDS } from './symbols';

test('suggests commands for a started backslash word, best match first', () => {
  expect(completions('a + \\alp', 8)!.items[0]!.name).toBe('\\alpha');
  expect(completions('\\int', 4)!.items[0]!.name).toBe('\\int');
  expect(completions('alp', 3)).toBeNull();
  expect(completions('\\alpha x', 8)).toBeNull();
});

test('finds commands by what they are called', () => {
  expect(completions('\\integral', 9)!.items.map((c) => c.name)).toContain('\\int');
});

test('puts the cursor into the first gap', () => {
  const match = completions('1+\\fra', 6)!;
  expect(applyCompletion('1+\\fra', match, match.items[0]!)).toEqual({ value: '1+\\frac{}{}', cursor: 8 });
});

test('a letter command is separated from the letter that follows', () => {
  const match = completions('\\alph', 5)!;
  expect(applyCompletion('\\alphx', match, match.items[0]!).value).toBe('\\alpha x');
});

test('every suggested command can be shown', () => {
  for (const { insert } of COMMANDS) {
    const filled = insert.replaceAll('{}', '{x}');
    expect([insert, renderMath(filled, true).error]).toEqual([insert, null]);
  }
});
