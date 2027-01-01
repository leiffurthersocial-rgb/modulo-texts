import { COMMANDS, type MathCommand } from './symbols';

export interface Completion {
  from: number;
  to: number;
  items: MathCommand[];
}

/** Suggestions for the command being typed just before the cursor. */
export function completions(value: string, cursor: number): Completion | null {
  const match = /\\([a-zA-Z]+)$/.exec(value.slice(0, cursor));
  // In the middle of a command, a suggestion would be put in front of the rest of it.
  if (!match || value[match.index - 1] === '\\' || /[a-zA-Z]/.test(value[cursor] ?? '')) return null;
  const query = match[1]!;
  const lower = query.toLowerCase();
  const score = ({ name, words }: MathCommand) => {
    const plain = name.slice(1);
    if (plain === query) return 0;
    if (plain.startsWith(query)) return 1;
    if (plain.toLowerCase().startsWith(lower)) return 2;
    if (words.split(' ').some((word) => word.startsWith(lower))) return 3;
    return 9;
  };
  const items = COMMANDS.map((command) => ({ command, rank: score(command) }))
    .filter(({ rank }) => rank < 9)
    .sort((a, b) => a.rank - b.rank)
    .slice(0, 6)
    .map(({ command }) => command);
  return items.length ? { from: match.index, to: cursor, items } : null;
}

/** Inserts LaTeX and puts the cursor into its first gap. */
export function insertLatex(value: string, from: number, to: number, insert: string): { value: string; cursor: number } {
  const gap = insert.indexOf('{}');
  const after = value.slice(to);
  const text = /\\[a-zA-Z]+$/.test(insert) && /^[a-zA-Z]/.test(after) ? `${insert} ` : insert;
  return { value: value.slice(0, from) + text + after, cursor: from + (gap >= 0 ? gap + 1 : text.length) };
}

export const applyCompletion = (value: string, { from, to }: Completion, command: MathCommand) =>
  insertLatex(value, from, to, command.insert);

/** Moves to the next empty gap, or the end. */
export function nextGap(value: string, cursor: number): number {
  const gap = value.indexOf('{}', cursor);
  if (gap >= 0) return gap + 1;
  const close = value.indexOf('}', cursor);
  return close >= 0 ? close + 1 : value.length;
}
