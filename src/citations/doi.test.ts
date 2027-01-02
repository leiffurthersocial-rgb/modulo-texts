import { expect, test } from 'vitest';
import { parseBibtex } from './bibtex';
import { addSources, findDois, lookUpDoi, removeSource } from './doi';

const CROSSREF = ' @article{LeCun_2015, title={Deep &amp; <i>fast</i> learning}, volume={521}, ISSN={1476-4687}, url={http://dx.doi.org/10.1038/nature14539}, DOI={10.1038/nature14539}, number={7553}, journal={Nature}, publisher={Springer}, author={LeCun, Yann and Bengio, Yoshua}, year={2015}, month=may, pages={436–444} }\n';
const answer = (status: number, text = '') => (() => Promise.resolve(new Response(text, { status }))) as typeof fetch;

test('DOIs are found in addresses and sentences', () => {
  expect(findDois('https://doi.org/10.1038/nature14539')).toEqual(['10.1038/nature14539']);
  expect(findDois('see doi:10.1000/ABC.1, and (10.1016/S0140-6736(97)11096-0).')).toEqual(['10.1000/ABC.1', '10.1016/S0140-6736(97)11096-0']);
  expect(findDois('https://doi.org/10.1002/%28SICI%291097')).toEqual(['10.1002/(SICI)1097']);
  expect(findDois('10.1000/a 10.1000/A')).toEqual(['10.1000/a']);
  expect(findDois('nothing here, 10.5 apples')).toEqual([]);
});

test('an answer becomes a tidy entry that can be read', async () => {
  const text = await lookUpDoi('10.1038/nature14539', answer(200, CROSSREF));
  const { entries, problems } = parseBibtex(text);
  expect(problems).toEqual([]);
  expect(entries.get('LeCun_2015')!.fields).toMatchObject({ title: 'Deep \\& fast learning', year: '2015', doi: '10.1038/nature14539' });
  expect(text.split('\n').length).toBeGreaterThan(5);
});

test('what went wrong is said in plain words', async () => {
  await expect(lookUpDoi('10.1/x', answer(404))).rejects.toThrow(/isn’t known/);
  await expect(lookUpDoi('10.1/x', answer(429))).rejects.toThrow(/too many/);
  await expect(lookUpDoi('10.1/x', answer(500))).rejects.toThrow(/try again/i);
  await expect(lookUpDoi('10.1/x', answer(200, '<html>'))).rejects.toThrow(/try again/i);
  await expect(lookUpDoi('10.1/x', (() => Promise.reject(new TypeError('x'))) as typeof fetch)).rejects.toThrow(/connection/);
});

test('sources are added once, and different ones keep different names', () => {
  const entry = (key: string, doi: string) => `@article{${key},\n  title = {T},\n  doi = {${doi}}\n}`;
  const one = addSources('', entry('A_2015', '10.1/a'));
  expect(one.keys).toEqual(['A_2015']);
  expect(addSources(one.bibliography, entry('A_2015', '10.1/A'))).toEqual({ bibliography: one.bibliography, keys: ['A_2015'] });
  const two = addSources(one.bibliography, entry('A_2015', '10.1/b'));
  expect(two.keys).toEqual(['A_2015b']);
  expect([...parseBibtex(two.bibliography).entries.keys()]).toEqual(['A_2015', 'A_2015b']);
});

test('one source is removed, and nothing else with it', () => {
  const file = '% mine\n@book{a, title={A}}\n\n@book{b, title={B {x}}}\n\n@book{c, title={C}}';
  expect(removeSource(file, 'b')).toBe('% mine\n@book{a, title={A}}\n\n@book{c, title={C}}');
  expect(removeSource(file, 'zzz')).toBe(file);
});
