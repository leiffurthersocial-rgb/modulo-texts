import { describe, expect, test } from 'vitest';
import { fromWords } from './words';
import { renderMath } from './render';

describe('formulas typed as in Word', () => {
  test.each([
    ['T = 2 pi sqrt(l/g)', 'T = 2 \\pi \\sqrt{l/g}'],
    ['T=2pi sqrt((l+1)/g)', 'T=2\\pi \\sqrt{(l+1)/g}'],
    ['√(x+1)', '\\sqrt{x+1}'],
    ['√2', '\\sqrt{2}'],
    ['sin(alpha) + cos(beta)', '\\sin(\\alpha) + \\cos(\\beta)'],
    ['alphax', 'alphax'],
    ['x^10 + y^-1 + z_12', 'x^{10} + y^{-1} + z_{12}'],
    ['e^(i pi)', 'e^{i \\pi}'],
    ['e^(-(x+1)^2/2)', 'e^{-(x+1)^2/2}'],
    ['(a+b)/(c+d)', '\\frac{a+b}{c+d}'],
    ['(a)/(b)/(c)', '\\frac{a}{b}/(c)'],
    ['sin(x)/(y)', '\\sin(x)/(y)'],
    ['f(x)/(y)', 'f(x)/(y)'],
    ['2*3 <= a -> b', '2\\cdot 3 \\le a \\to b'],
    ['a >= b', 'a \\ge b'],
    ['a<=b', 'a\\le b'],
    ['a +- b', 'a \\pm b'],
    ['3+-2', '3+-2'],
    ['a != b', 'a \\ne b'],
    ['n!=6', 'n!=6'],
    ['sum_(i=1)^n x_i', '\\sum_{i=1}^n x_i'],
    ['int_0^10 f dx', '\\int_0^{10} f dx'],
    ['vec(F) = m vec(a)', '\\vec{F} = m \\vec{a}'],
    ['lim_(x->infinity)', '\\lim_{x\\to \\infty}'],
    ['x^*', 'x^*'],
    ['sqrt(x', 'sqrt(x'],
    ['x^(', 'x^('],
    ['x^1', 'x^1'],
    ['T_max - T_min', 'T_{\\text{max}} - T_{\\text{min}}'],
    ['E_int + V_(exp)', 'E_{\\text{int}} + V_{\\text{exp}}'],
    ['E_{int}', 'E_{int}'],
    ['x_alpha', 'x_\\alpha'],
    ['a approx b', 'a \\approx b'],
    ['a times b', 'a \\times b'],
    ['x^{10}', 'x^{10}'],
  ])('%s', (typed, latex) => {
    expect(fromWords(typed)).toBe(latex);
    if (typed === 'sqrt(x' || typed === 'x^(') return;
    expect(renderMath(fromWords(typed), false).error).toBeNull();
  });

  test.each([
    '\\frac{a}{b} * c', '\\pi r^2', '\\sin x', '\\text{pi and sin(x)}', '\\begin{align} a &= b \\\\ c &= d \\end{align}', '\\mathrm{sin}\\,x', 'f^{(n)}(x)',
    '\\operatorname{sqrt}(x)', '(a+b)/(c+d) \\cdot x', '\\label{eq:pi}', '\\textcolor{red}{x}', 'x_ix_j', '\\sqrt[3]{x}', '\\left(a\\right)/(b)', "f'(x)", '\\{1, 2\\}', 'a \\% b',
  ])('LaTeX stays as it is: %s', (latex) => expect(fromWords(latex)).toBe(latex));

  test('reading a second time changes nothing', () => {
    for (const typed of ['T = 2 pi sqrt(l/g)', 'e^(-(x+1)^2/2)', '(a+b)/(c+d) * x^10']) expect(fromWords(fromWords(typed))).toBe(fromWords(typed));
  });
});
