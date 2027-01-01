import { describe, expect, test } from 'vitest';
import { doc, n, p } from '../schema/build';
import { parseBibtex, parseNames, plainLatex } from './bibtex';
import { computeCitations } from './citations';
import { formatEntry, type CitationStyle } from './format';

const BIB = String.raw`
% a comment with @ in it
@string{prl = "Phys. Rev. Lett."}
@article{einstein05,
  author = {Einstein, Albert},
  title = {Zur {Elektrodynamik} bewegter K{\"o}rper},
  journal = "Annalen der Physik", volume = 322, number = {10}, pages = {891--921}, year = 1905,
  doi = {10.1002/andp.19053221004},
}
@Article{abbott2016, author = {Abbott, B. P. and Abbott, R. and Abbott, T. D. and others},
  title = {Observation of Gravitational Waves with $M \approx 30\,M_\odot$}, journal = prl # { X}, year = {2016}, month = feb}
@book{knuth, author = "Donald E. Knuth", title = {The {\TeX}book}, publisher = {Addison-Wesley}, address={Reading}, year = {1984}, edition = {2nd}}
@inproceedings{gomez, author = {Jos{\'e} G{\'o}mez and Ludwig van der Berg and {CERN Collaboration}}, title = {Why?}, booktitle = {Proc. ICML}, pages = {7}, year = {2020}}
@misc{web, title = {A page}, url = {https://example.org/a_b?x=1}, year = {2021}}
@article{broken, title = {No end
@article{after, author = {Nach, Name}, title = {Still read}, journal = {J}, year = {2020}}
`;
const { entries, problems } = parseBibtex(BIB);
const show = (key: string, style: CitationStyle, language: 'en-GB' | 'de-DE' | 'fr' = 'en-GB') =>
  formatEntry(entries.get(key)!, style, language).map(({ text, italic, math }) => (math ? `$${text}$` : italic ? `*${text}*` : text)).join('').replaceAll('\u00a0', ' ');

describe('BibTeX', () => {
  test('good entries are read and a damaged one is reported', () => {
    expect([...entries.keys()]).toEqual(['einstein05', 'abbott2016', 'knuth', 'gomez', 'web', 'after']);
    expect(problems).toHaveLength(1);
    expect(problems[0]).toMatch(/“broken” in line 15/);
    expect(entries.get('abbott2016')!.fields.journal).toBe('Phys. Rev. Lett. X');
  });
  test('something that is not BibTeX is reported', () => {
    expect(parseBibtex('hello, me@example.org').problems).toHaveLength(1);
    expect(parseBibtex('').problems).toEqual([]);
  });
  test('accents become letters', () => {
    expect(plainLatex(String.raw`Erd\H{o}s, {\v{S}}koda, \c{C}a\u{g}lar, \AA ngstr\"om, Ma\~nana, Na{\"\i}ve, \L{}ukasz, Stra{\ss}e, A \& B, 50\%`)).toBe('Erdős, Škoda, Çağlar, Ångström, Mañana, Naïve, Łukasz, Straße, A & B, 50%');
  });
  test('names in every usual form', () => {
    expect(parseNames('Ludwig van Beethoven and {Barnes and Noble} and King, Jr., Martin Luther and de la Cruz, Ana and Plato')).toEqual({
      names: [
        { given: 'Ludwig', family: 'van Beethoven' }, { given: '', family: 'Barnes and Noble' }, { given: 'Martin Luther', family: 'King Jr.' },
        { given: 'Ana', family: 'de la Cruz' }, { given: '', family: 'Plato' },
      ],
      others: false,
    });
  });
});

test('sources in the numbered style', () => {
  expect(show('einstein05', 'numeric')).toBe('A. Einstein, “Zur Elektrodynamik bewegter Körper”, *Annalen der Physik*, vol. 322, no. 10, pp. 891–921, 1905, doi:10.1002/andp.19053221004.');
  expect(show('abbott2016', 'numeric')).toBe('B. P. Abbott, R. Abbott, T. D. Abbott, et al., “Observation of Gravitational Waves with $M \\approx 30\\,M_\\odot$”, *Phys. Rev. Lett. X*, 2016.');
  expect(show('knuth', 'numeric')).toBe('D. E. Knuth, *The TeXbook*, 2nd ed., Reading: Addison-Wesley, 1984.');
  expect(show('gomez', 'numeric', 'de-DE')).toBe('J. Gómez, L. van der Berg und CERN Collaboration, „Why?“, in *Proc. ICML*, S. 7, 2020.');
  expect(show('gomez', 'numeric', 'fr')).toContain('« Why? »');
  expect(show('web', 'numeric')).toBe('“A page”, 2021, https://example.org/a_b?x=1.');
});

test('sources in the author and year style', () => {
  expect(show('einstein05', 'author-year')).toBe('Einstein, A. (1905). Zur Elektrodynamik bewegter Körper. *Annalen der Physik*, *322*(10), 891–921. doi:10.1002/andp.19053221004.');
  expect(show('gomez', 'author-year')).toBe('Gómez, J., van der Berg, L., and CERN Collaboration (2020). Why? In *Proc. ICML*, p. 7.');
  expect(show('web', 'author-year')).toBe('A page (2021). https://example.org/a_b?x=1.');
});

describe('citations in the text', () => {
  const cite = (key: string) => n('citation', { key });
  const body = doc(p('a', cite('knuth'), cite('einstein05'), ' b ', cite('knuth'), cite('gone')), p(cite('after')));
  test('are numbered in order of appearance and share brackets', () => {
    const { texts, sources, missing } = computeCitations(body, entries, 'numeric', 'en-GB');
    expect([...missing]).toEqual(['gone']);
    expect([...texts.values()]).toEqual(['[1, ', '2]', '[1, ', 'gone?]', '[3]']);
    expect(sources.map(({ key, label }) => [key, label])).toEqual([['knuth', '[1]'], ['einstein05', '[2]'], ['after', '[3]']]);
  });
  test('or by author and year, in alphabetical order', () => {
    const { texts, sources } = computeCitations(body, entries, 'author-year', 'en-GB');
    expect([...texts.values()]).toEqual(['(Knuth, 1984; ', 'Einstein, 1905)', '(Knuth, 1984; ', 'gone?)', '(Nach, 2020)']);
    expect(sources.map(({ key }) => key)).toEqual(['einstein05', 'knuth', 'after']);
  });
  test('same authors in the same year are told apart', () => {
    const twice = parseBibtex('@misc{b, author={A, B}, title={Second}, year=2020}\n@misc{a, author={A, B}, title={First}, year=2020}').entries;
    const { texts, sources } = computeCitations(doc(p(cite('b'), ' ', cite('a'))), twice, 'author-year', 'en-GB');
    expect([...texts.values()]).toEqual(['(A, 2020a)', '(A, 2020b)']);
    expect(sources[0]!.segments[0]!.text).toContain('(2020a)');
  });
});

describe('what other programs write', () => {
  const made = (source: string, style: CitationStyle = 'numeric') => {
    const all = parseBibtex(source).entries;
    const segments = formatEntry([...all.values()][0]!, style, 'en-GB');
    return { text: segments.map(({ text }) => text).join('').replaceAll('\u00a0', ' '), href: segments.find(({ href }) => href)?.href };
  };
  test('an address in howpublished, and braces in one', () => {
    expect(made('@misc{a, author={Smith, J.}, title={My page}, howpublished={\\url{https://example.org/page}}, year={2020}}')).toEqual({ text: 'J. Smith, “My page”, 2020, https://example.org/page.', href: 'https://example.org/page' });
    expect(made('@misc{a, title={T}, url={https://example.org/a{\\_}b?x=1{\\&}y=2}}').href).toBe('https://example.org/a_b?x=1&y=2');
  });
  test('fields of the volume an entry is part of', () => {
    expect(made('@inproceedings{a, author={Smith, J.}, title={T}, crossref={conf}}\n@proceedings{conf, title={Proc. X}, year={2019}, publisher={ACM}}').text).toBe('J. Smith, “T”, in Proc. X, ACM, 2019.');
  });
  test('signs, initials and HTML', () => {
    expect(plainLatex(String.raw`p {\textless} 0.05 and 5 {\textmu}m, 20 {\textdegree}C {\textpm} 1, \unknown x, {\em y}`)).toBe('p < 0.05 and 5 µm, 20 °C ± 1, unknown x, y');
    expect(plainLatex('A \\&amp; B &amp; C in <i>Drosophila</i>')).toBe('A & B & C in Drosophila');
    expect(made('@misc{a, author={Smith, J.P. and Hill, EL and Sartre, J.-P. and Ng, Jo}, title={T}, year={2020}}').text).toMatch(/^J\. P\. Smith, E\. L\. Hill, J\.-P\. Sartre, and J\. Ng,/);
  });
  test('hundreds of sources are quick after the first time', () => {
    const names = Array.from({ length: 7 }, (_, i) => `Family${i}, Given Name${i}`).join(' and ');
    const many = parseBibtex(Array.from({ length: 400 }, (_, i) => `@article{k${i}, author={${names}}, title={Title ${i}}, journal={J}, year={${1900 + (i % 100)}}}`).join('\n')).entries;
    const body = doc(...Array.from({ length: 400 }, (_, i) => p('x', n('citation', { key: `k${i}` }), ' y ', n('citation', { key: `k${(i * 7) % 400}` }))));
    const first = computeCitations(body, many, 'author-year', 'en-GB');
    const start = performance.now();
    for (let i = 0; i < 5; i++) expect(computeCitations(body, many, 'author-year', 'en-GB').sources).toBe(first.sources);
    expect((performance.now() - start) / 5).toBeLessThan(25);
  });
});

describe('details of a source', () => {
  const line = (bibtex: string, language: 'en-GB' | 'de-DE' | 'fr' = 'en-GB') =>
    formatEntry([...parseBibtex(bibtex).entries.values()][0]!, 'numeric', language).map(({ text }) => text).join('');
  test.each([['2', 'en-GB', '2nd ed.'], ['Third', 'en-GB', '3rd ed.'], ['11', 'en-GB', '11th ed.'], ['2nd', 'de-DE', '2. Aufl.'], ['1', 'fr', '1re éd.'], ['Revised', 'en-GB', 'Revised ed.']] as const)('edition %s in %s', (edition, language, expected) => {
    expect(line(`@book{a, title={T}, author={A B}, year=2000, edition={${edition}}}`, language)).toContain(expected);
  });
  test('a journal is named without its publisher, a book with it', () => {
    expect(line('@article{a, title={T}, author={A B}, year=2000, journal={J}, publisher={Wiley}}')).not.toContain('Wiley');
    expect(line('@book{a, title={T}, author={A B}, year=2000, publisher={Wiley}}')).toContain('Wiley');
  });
});

describe('pages and names in a citation', () => {
  const body = doc(p(n('citation', { key: 'knuth', page: '12' }), n('citation', { key: 'einstein05', page: 'ch. 3' }), ' and ', n('citation', { key: 'knuth', named: true, page: '3-5' }), n('citation', { key: 'gone', named: true })));
  test.each([
    ['numeric', 'en-GB', ['[1, p.\u00a012; ', '2, ch. 3]', 'Knuth\u00a0[1, pp.\u00a03–5]', '[gone?]']],
    ['author-year', 'de-DE', ['(Knuth, 1984, S.\u00a012; ', 'Einstein, 1905, ch. 3)', 'Knuth\u00a0(1984, S.\u00a03–5)', '(gone?)']],
  ] as const)('%s in %s', (style, language, expected) => {
    expect([...computeCitations(body, entries, style, language).texts.values()]).toEqual(expected);
  });
});

test('a citation in a footnote reads as in the PDF', () => {
  const body = doc(p('x', n('footnote', null, n('citation', { key: 'newton', page: '12', named: true }))));
  const { entries } = parseBibtex('@book{newton, author={Isaac Newton}, title={Principia}, year={1687}}');
  const made = computeCitations(body, entries, 'author-year', 'en-GB');
  const cited = body.firstChild!.lastChild!.firstChild!;
  expect(made.textOf(cited)).toBe(made.byNode.get(cited));
  expect(made.textOf(cited.type.create(cited.attrs))).toBe('Newton\u00a0(1687, p.\u00a012)');
});
