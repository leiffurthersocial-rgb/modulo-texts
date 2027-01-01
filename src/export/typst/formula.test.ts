import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { describe, expect, test } from 'vitest';
import { renderMath } from '../../math/render';
import { createEngine } from './engine';
import { FONT_FILES } from './fonts';
import { formulaText, toTypstFormula } from './formula';

const require = createRequire(import.meta.url);
const FORMULAS = readFileSync('src/export/typst/fixtures/formulas.txt', 'utf8').trim().split('\n');
const source = (latex: string, display = true) => {
  const made = toTypstFormula(latex, display);
  return 'error' in made ? `error: ${made.error}` : made.source;
};
/** Letters instead of their codes, to make the results readable. */
const readable = (latex: string, display = true) => source(latex, display).replace(/\\u\{([\da-f]+)\}/g, (_all, code: string) => String.fromCodePoint(parseInt(code, 16)));

test('signs, operators and relations get TeX’s classes', () => {
  expect(readable('a+b=-c')).toBe('aclass("binary",+)bclass("relation",=)class("normal",−)c');
  expect(readable('f(x)')).toBe('fclass("opening",()xclass("closing",))');
  expect(readable('\\alpha, \\Gamma')).toBe('αclass("punctuation",,)Γ');
});

test('fractions, roots and scripts', () => {
  expect(readable('\\frac{a}{b}')).toBe('frac(a,b)');
  expect(readable('\\sqrt[3]{x}')).toBe('root(3,x)');
  expect(readable('x_i^2')).toBe('attach(x,tr:2,br:i)');
  expect(readable("f'")).toBe('attach(f,tr:#math.primes(1))');
});

test('a script belongs to everything in front of it', () => {
  expect(source('\\text{CO}_2')).toBe('attach(class("normal",words("CO")),br:2)'.replace('br:2', 'br:\\u{32}'));
  for (const [latex, letters] of [['\\textcolor{red}{abc}^2', 'abc'], ['{\\color{red}ab+c}^2', 'ab+c'], ['\\mbox{rate}_i', 'rate'], ['{\\displaystyle ab}_c', 'ab'], ['{\\small xy}^2', 'xy'], ['\\pmb{AB}^2', 'AB'], ['\\text{Größe}_{\\text{max}}', 'Größe']] as const)
    for (const letter of letters) expect(readable(latex), latex).toContain(letter);
});

test('spaces next to a sign are added up, as Typst keeps only one', () => {
  expect(readable('a\\!=b')).toMatch(/^agap\(#\{[^}]+\+[^}]+\}\)class\("relation",=\)b$/);
  expect(readable('a\\!=\\!b', false)).not.toMatch(/gap\([^()]*\)gap\(/);
});

test('double lines between columns stay double', () => {
  expect(source('\\begin{array}{c||c}a&b\\end{array}')).toContain('vline:(1,2,)');
});

test('an empty cell at the end of a row leaves the next row alone', () => {
  expect(source('\\begin{aligned}a\\\\\\\\b\\end{aligned}')).not.toMatch(/#\[\];/);
});

test('limits stand below in an equation and beside in the text', () => {
  expect(readable('\\sum_i x')).toBe('attach(limits(class("large",∑),inline:#false),b:i)x');
});

test('the words of a formula can’t be read as Typst', () => {
  expect(source('\\text{a "b" \\#c \\$ \\_ [d]}')).toBe('words("a \\"b\\" #c $ _ [d]")');
});

test('a tag is given separately', () => {
  expect(toTypstFormula('a \\tag{1}', true)).toMatchObject({ tag: expect.stringContaining('words("') });
  expect(toTypstFormula('a', true)).toMatchObject({ tag: null });
});

test('what can’t be printed is refused, with a reason', () => {
  expect(source('\\begin{CD}A @>>> B\\end{CD}')).toBe('error: Diagrams can’t be printed');
  expect(source('\\frac{a')).toMatch(/^error: .*end of input/i);
  expect(source('\\unknown')).toMatch(/^error: .*\\unknown/);
});

test('a formula in plain letters', () => {
  expect(formulaText('\\alpha^2 + x_i < 3')).toBe('α2+xi<3');
  expect(formulaText('\\frac{')).toBe('\\frac{');
});

describe('hundreds of formulas', () => {
  const made = [true, false].flatMap((display) => FORMULAS.map((latex) => ({ latex, display, result: toTypstFormula(latex, display) })));
  const good = made.flatMap(({ latex, display, result }) => ('error' in result ? [] : [{ latex, display, source: result.source }]));

  test('only a few of those the editor can show can’t be printed', () => {
    const refused = made.filter(({ latex, display, result }) => 'error' in result && renderMath(latex, display).error === null);
    expect(refused.map(({ latex }) => latex)).toMatchSnapshot();
    expect(good.length).toBeGreaterThan(1050);
  });

  test('all of them compile', { timeout: 60_000 }, async () => {
    const file = (path: string) => new Uint8Array(readFileSync(path));
    const engine = await createEngine({
      wasm: file(require.resolve('@myriaddreamin/typst-ts-web-compiler/wasm')),
      fonts: FONT_FILES.libertinus.map((name) => file(`public/fonts/${name}`)),
    });
    const { layoutFor } = await import('../../template/layout');
    const { DEFAULT_SETTINGS } = await import('../../schema/settings');
    const { broken, missing } = await engine.typeset({
      source: `#import "/template.typ": *\n${good.map(({ display }, i) => (display ? `#display-math(${i}, none)` : `#inline-math(${i})`)).join('\n\n')}`,
      formulas: good, layout: JSON.stringify(layoutFor(DEFAULT_SETTINGS)), files: [],
    });
    expect(broken).toEqual([]);
    expect(missing).toMatchSnapshot();
  });
});
