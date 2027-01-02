import { expect, test } from 'vitest';
import { doc, h, n, p } from '../schema/build';
import { letterNear, lettersOfDocument, lettersOfPages, match, placeAt, positionOf, type PageText } from './follow';

/** A page with one line per text, as PDF.js reports it: y goes up, and a line stands on its lower edge. */
const page = (...lines: string[]): PageText => ({
  width: 600, height: 800,
  items: lines.map((str, i) => ({ str, x: 50, y: 750 - i * 20, width: str.length * 6, height: 11 })),
});
const text = doc(
  h(1, null, 'Small swings'),
  p('A mass ', n('math_inline', { latex: 'm' }), ' hangs on a light rod and swings through an angle.'),
  p('The period does not depend on how far it swings.'),
  h(1, null, 'Large swings'),
  p('The period does not stay the same when the pendulum swings far.'),
);
const pages = [
  page('1 Small swings', 'A mass 𝑚 hangs on a light rod and swings thr-', 'ough an angle.', 'The period does not depend on how far it swings.'),
  page('2 Large swings', 'The period does not stay the same when the pendulum', 'swings far.'),
];

const positionIn = (words: string) => {
  let found = -1;
  text.descendants((node, pos) => {
    if (node.isText && node.text!.includes(words)) found = pos + node.text!.indexOf(words);
  });
  return found;
};

test('a place in the text is found on its page, also in a divided word', () => {
  const [from, to] = [lettersOfDocument(text), lettersOfPages(pages)];
  const find = (words: string) => placeAt(to, match(from, from.at(positionIn(words)), to)!);
  expect(find('Small')).toMatchObject({ page: 0, line: 0 });
  expect(find('light rod')).toMatchObject({ page: 0, line: 1 });
  expect(find('angle.')).toMatchObject({ page: 0, line: 2 });
  expect(find('depend')).toMatchObject({ page: 0, line: 3 });
  expect(find('swings far')).toMatchObject({ page: 1, line: 2 });
});

test('of two places with the same words, the one at about the same point counts', () => {
  const same = doc(...Array.from({ length: 9 }, (_, i) => p(i % 4 === 0 ? 'The same words stand here once more.' : `Something else entirely, number ${'abcdefghi'[i]}.`)));
  const lines = same.children.map((node) => node.textContent);
  const [from, to] = [lettersOfDocument(same), lettersOfPages([page(...lines)])];
  same.forEach((_node, offset, i) => {
    if (i % 4 === 0) expect(placeAt(to, match(from, from.at(offset + 5), to)!).line).toBe(i);
  });
});

test('a tap on the page leads to the same words in the text', () => {
  const [from, to] = [lettersOfDocument(text), lettersOfPages(pages)];
  const tap = (number: number, line: number, letter: number) => match(to, positionOf(to, pages, number, 50 + letter * 6 + 1, 50 + line * 20 - 4)!, from)!;
  const near = (at: number, words: string) => expect(Math.abs(from.positions[at]! - positionIn(words))).toBeLessThan(3);
  near(tap(0, 3, 20), 'depend');
  near(tap(1, 2, 7), 'far.');
  near(tap(0, 1, 20), 'light rod');
});

test('a tap beside the text means the nearest line, and an empty page means nothing', () => {
  const to = lettersOfPages(pages);
  expect(placeAt(to, positionOf(to, pages, 0, 590, 760)!)).toMatchObject({ page: 0, line: 3 });
  const empty = [page()];
  expect(positionOf(lettersOfPages(empty), empty, 0, 100, 100)).toBeNull();
});

test('the cursor at the end of a paragraph, or at a formula, means the line it is in', () => {
  const [from, to] = [lettersOfDocument(text), lettersOfPages(pages)];
  const lineOf = (position: number) => placeAt(to, match(from, letterNear(from, text.resolve(position)), to)!);
  expect(lineOf(positionIn('The period does not depend') + 'The period does not depend on how far it swings.'.length)).toMatchObject({ page: 0, line: 3 });
  expect(lineOf(positionIn(' hangs') - 1)).toMatchObject({ page: 0, line: 1 });
  expect(lineOf(text.content.size - 1)).toMatchObject({ page: 1, line: 2 });
});

test('what is nowhere on the pages is not found', () => {
  const from = lettersOfDocument(doc(p('Words that were typed after the pages were made')));
  expect(match(from, 5, lettersOfPages(pages))).toBeNull();
  expect(match(lettersOfDocument(doc(p())), 0, lettersOfPages(pages))).toBeNull();
});
