import { describe, expect, test } from 'vitest';
import { parseBibtex } from './bibtex';
import { entryFrom, splitAuthors } from './byHand';
import { formatEntry } from './format';

test.each([
  ['Jane Orr, Max Muster', ['Jane Orr', 'Max Muster']],
  ['Orr, Jane; Muster, Max', ['Orr, Jane', 'Muster, Max']],
  ['Orr, Jane', ['Orr, Jane']],
  ['Jane Orr and Max Muster', ['Jane Orr', 'Max Muster']],
  ['Jane Orr, Li Wei und Max Muster', ['Jane Orr', 'Li Wei', 'Max Muster']],
  ['Plato', ['Plato']],
  ['', []],
])('the names in %s', (text, names) => expect(splitAuthors(text)).toEqual(names));

describe('an entry typed by hand', () => {
  const shown = (source: string) => {
    const { entries, problems } = parseBibtex(source);
    expect(problems).toEqual([]);
    return formatEntry([...entries.values()][0]!, 'numeric', 'en-GB').map(({ text }) => text).join('').replaceAll('\u00a0', ' ');
  };
  test('comes out as it was meant', () => {
    expect(shown(entryFrom({ kind: 'article', authors: 'Jane Orr, Max Muster', title: 'Heat & {cold} at 50%', year: '2020', where: 'J. Phys.', volume: '3', pages: '4-9' }))).toMatch(/^J\. Orr and M\. Muster, .*Heat & \{cold\} at 50%.*J\. Phys\., vol\. 3, pp\. 4–9, 2020/);
    expect(shown(entryFrom({ kind: 'book', authors: 'Müller, Eva', title: 'Wärme', year: '1999', where: 'Springer' }))).toMatch(/E\. Müller, Wärme.*Springer, 1999/);
    expect(shown(entryFrom({ kind: 'website', authors: '“World Health Organization”', title: 'Facts', year: '2024', where: 'https://who.int/a_b?x=1&y=2' }))).toMatch(/World Health Organization, .*Facts.*https:\/\/who\.int\/a_b\?x=1&y=2/);
  });
  test('gets a short key', () => {
    expect(entryFrom({ kind: 'book', authors: 'Eva Größe', title: 'T', year: '1999', where: '' })).toMatch(/^@book\{grosse1999,/);
    expect(entryFrom({ kind: 'website', authors: '', title: 'Über uns', year: '', where: '' })).toMatch(/^@misc\{uber,/);
  });
});
