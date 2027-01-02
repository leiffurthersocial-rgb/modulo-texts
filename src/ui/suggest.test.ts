import { EditorState } from 'prosemirror-state';
import { expect, test } from 'vitest';
import { doc, equation, figure, h, p } from '../schema/build';
import { DEFAULT_SETTINGS } from '../schema/settings';
import { numbers } from '../editor/plugins/numbers';
import { findSources, referenceTargets } from './SuggestMenu';

const BIB = '@article{a, author={Frémont, Émile}, title={Sur la fracture}, year={1901}}\n@book{b, author={Ott, Jana}, title={Fractions}, year={1999}}';
const state = EditorState.create({
  doc: doc(h(1, 's', 'Fractures'), equation('e1', '\\frac{a}{b} + \\theta'), equation('e2', 'x'), figure('f', 'pic', 'A broken rod'), p('x')),
  plugins: [numbers(() => ({ settings: DEFAULT_SETTINGS, bibliography: '' }))],
});
const targets = (query: string) => referenceTargets(state, query, 'en-GB').map(({ label }) => label.id);
const sources = (query: string) => findSources(BIB, query, 'en-GB').sort((a, b) => a.rank - b.rank).map(({ key }) => key);

test('an equation is found by its letters, not by its commands', () => {
  expect(targets('frac')).toEqual(['s']);
  expect(targets('theta')).toEqual(['e1']);
  expect(targets('equation')).toEqual(['e1', 'e2']);
});

test('sources are found without accents, and by how their name begins first', () => {
  expect(sources('fremont')).toEqual(['a']);
  expect(sources('fr')).toEqual(['a', 'b']);
  expect(sources('ott')).toEqual(['b']);
});
