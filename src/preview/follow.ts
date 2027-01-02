import type { Node, ResolvedPos } from 'prosemirror-model';

/**
 * Finds a place in the document on the finished pages, and the other way round, by the words that stand there.
 * Both are reduced to their letters, as spaces, hyphens, signs and numbers can differ between the two.
 */
export interface Letters {
  /** Letters only, in small. A break stands for what looks different in the PDF, such as a formula. */
  text: string;
}

const BREAK = '\n';
const LETTER = /\p{L}/u;

/** In small and without ligatures or special letters. Formulas use letters of their own, which are left out. */
const NONE: string[] = [];
const known = new Map<string, string[]>();
function plain(char: string): string[] {
  let letters = known.get(char);
  if (!letters) {
    const all = [...char.normalize('NFKC').toLowerCase()].filter((each) => LETTER.test(each));
    known.set(char, (letters = all.length ? all : NONE));
  }
  return letters;
}

export interface DocumentLetters extends Letters {
  /** Where each letter stands in the document. */
  positions: number[];
  /** The first letter at or after a position. */
  at: (position: number) => number;
}

export function lettersOfDocument(body: Node): DocumentLetters {
  let text = '';
  const positions: number[] = [];
  const add = (letter: string, position: number) => {
    text += letter;
    for (let i = 0; i < letter.length; i++) positions.push(position);
  };
  body.descendants((node, pos) => {
    if (node.isText) {
      let offset = 0;
      for (const char of node.text!) {
        for (const letter of plain(char)) add(letter, pos + offset);
        offset += char.length;
      }
    } else if (node.isInline && node.type.name !== 'hard_break') {
      add(BREAK, pos);
      // A note stands at the foot of the page, and not in the middle of the sentence.
      return false;
    }
    return true;
  });
  const at = (position: number) => {
    let [low, high] = [0, positions.length];
    while (low < high) {
      const middle = (low + high) >> 1;
      if (positions[middle]! < position) low = middle + 1;
      else high = middle;
    }
    return Math.min(low, Math.max(0, positions.length - 1));
  };
  return { text, positions, at };
}

/** The letter that stands for the cursor: the next one in its own paragraph, or else the one before it. */
export function letterNear({ text, positions, at }: DocumentLetters, $pos: ResolvedPos): number {
  const next = at($pos.pos);
  const end = $pos.depth ? $pos.end() : $pos.pos;
  let letter = next > 0 && positions[next]! >= end ? next - 1 : next;
  // A formula has no letters to compare. Its neighbours are on the same line, or close.
  for (let step = 1; text[letter] === BREAK && step < 50; step++) {
    if (text[letter - step] && text[letter - step] !== BREAK) letter -= step;
    else if (text[letter + step] && text[letter + step] !== BREAK) letter += step;
  }
  return letter;
}

/** A piece of text on a page, in the units of the PDF, measured from the lower left corner. */
export interface PageItem { str: string; x: number; y: number; width: number; height: number }
export interface PageText { width: number; height: number; items: PageItem[] }

export interface PageLetters extends Letters {
  /** Page and piece of each letter. */
  places: { page: number; line: number }[];
  /** Where each piece starts, per page. */
  starts: number[][];
}

/** Letters made for formulas, such as 𝑚. They stand for a formula and not for a word. */
const MATH = /[\u{1D400}-\u{1D7FF}]/u;

export function lettersOfPages(pages: readonly PageText[]): PageLetters {
  let text = '';
  const places: PageLetters['places'] = [];
  const starts = pages.map(({ items }, page) => items.map(({ str }, line) => {
    const start = text.length;
    for (const char of str) {
      for (const letter of MATH.test(char) ? [BREAK] : plain(char)) {
        text += letter;
        for (let i = 0; i < letter.length; i++) places.push({ page, line });
      }
    }
    return start;
  }));
  return { text, places, starts };
}

/** How many letters are compared. Many are surer, few are also found next to a formula or a fresh change. */
const LENGTHS = [36, 20, 12, 8];

/** The letter in `to` that is the one at `at` in `from`, judged by the letters around it. */
export function match(from: Letters, at: number, to: Letters): number | null {
  const goal = (at / Math.max(1, from.text.length)) * to.text.length;
  for (const length of LENGTHS) {
    for (const before of [Math.floor(length / 2), 0, length - 1]) {
      const start = at - before;
      const words = start < 0 ? '' : from.text.slice(start, start + length);
      if (words.length < length || words.includes(BREAK)) continue;
      let best: number | null = null;
      for (let found = to.text.indexOf(words); found >= 0; found = to.text.indexOf(words, found + 1)) {
        if (best === null || Math.abs(found + before - goal) < Math.abs(best - goal)) best = found + before;
      }
      if (best !== null) return best;
    }
  }
  return null;
}

export const placeAt = ({ places }: PageLetters, letter: number): { page: number; line: number } => places[letter]!;

/** The letter at a point of a page, or the nearest one. The point is measured from the upper left corner. */
export function positionOf({ starts, places, text }: PageLetters, pages: readonly PageText[], page: number, x: number, y: number): number | null {
  const { items, height } = pages[page]!;
  let best: { line: number; distance: number } | null = null;
  for (const [line, item] of items.entries()) {
    const start = starts[page]![line]!;
    if (places[start]?.line !== line || places[start].page !== page) continue; // Has no letters.
    const middle = height - item.y - item.height / 3;
    const beside = Math.max(0, item.x - x, x - item.x - item.width);
    // Lines are long and low: what is beside the point is nearer than what is above or below it.
    const distance = Math.abs(y - middle) * 4 + beside;
    if (!best || distance < best.distance) best = { line, distance };
  }
  if (!best) return null;
  const item = items[best.line]!;
  const start = starts[page]![best.line]!;
  let end = start;
  while (end < text.length && places[end]!.page === page && places[end]!.line === best.line) end++;
  const share = Math.min(1, Math.max(0, (x - item.x) / Math.max(1, item.width)));
  return Math.min(end - 1, start + Math.floor(share * (end - start)));
}
