export interface MathCommand {
  name: string;
  /** What gets inserted. The cursor goes into the first empty pair of braces. */
  insert: string;
  /** Other words people look for. */
  words: string;
}

const c = (name: string, words = '', insert = name): MathCommand => ({ name, insert, words });
const greek = 'alpha beta gamma delta epsilon varepsilon zeta eta theta vartheta iota kappa lambda mu nu xi pi rho sigma tau upsilon phi varphi chi psi omega Gamma Delta Theta Lambda Xi Pi Sigma Phi Psi Omega'
  .split(' ')
  .map((name) => c(`\\${name}`, 'greek'));

export const COMMANDS: MathCommand[] = [
  c('\\frac', 'fraction divide over', '\\frac{}{}'),
  c('\\sqrt', 'square root', '\\sqrt{}'),
  c('\\sqrt[n]', 'nth cube root', '\\sqrt[3]{}'),
  c('\\sum', 'sum total', '\\sum_{}^{}'),
  c('\\int', 'integral', '\\int_{}^{}'),
  c('\\iint', 'double integral'),
  c('\\oint', 'closed contour integral'),
  c('\\prod', 'product', '\\prod_{}^{}'),
  c('\\lim', 'limit', '\\lim_{}'),
  c('\\partial', 'derivative del'),
  c('\\nabla', 'gradient del'),
  c('\\infty', 'infinity'),
  c('\\binom', 'binomial choose', '\\binom{}{}'),
  ...greek,
  c('\\cdot', 'times multiply dot'), c('\\times', 'multiply cross'), c('\\pm', 'plus minus'), c('\\mp', 'minus plus'), c('\\div', 'divide'),
  c('\\leq', 'less equal'), c('\\geq', 'greater equal'), c('\\neq', 'not equal'), c('\\approx', 'almost equal about'), c('\\equiv', 'identical'),
  c('\\sim', 'similar distributed'), c('\\propto', 'proportional'), c('\\ll', 'much less'), c('\\gg', 'much greater'),
  c('\\to', 'arrow right'), c('\\rightarrow', 'arrow right'), c('\\leftarrow', 'arrow left'), c('\\Rightarrow', 'implies'), c('\\Leftrightarrow', 'equivalent iff'), c('\\mapsto', 'maps'),
  c('\\in', 'element'), c('\\notin', 'not element'), c('\\subset', 'subset'), c('\\subseteq', 'subset equal'), c('\\cup', 'union'), c('\\cap', 'intersection'), c('\\emptyset', 'empty set'), c('\\setminus', 'without'),
  c('\\forall', 'for all'), c('\\exists', 'there is'), c('\\neg', 'not'), c('\\land', 'and'), c('\\lor', 'or'),
  c('\\mathbb', 'blackboard double struck set numbers', '\\mathbb{}'), c('\\mathcal', 'script calligraphic', '\\mathcal{}'), c('\\mathbf', 'bold upright', '\\mathbf{}'), c('\\boldsymbol', 'bold', '\\boldsymbol{}'), c('\\mathrm', 'upright roman', '\\mathrm{}'),
  c('\\text', 'words', '\\text{}'), c('\\operatorname', 'function name', '\\operatorname{}'),
  c('\\hat', 'accent', '\\hat{}'), c('\\bar', 'accent mean', '\\bar{}'), c('\\vec', 'accent arrow vector', '\\vec{}'), c('\\tilde', 'accent', '\\tilde{}'), c('\\dot', 'accent time derivative', '\\dot{}'), c('\\ddot', 'accent second derivative', '\\ddot{}'),
  c('\\overline', 'line above conjugate', '\\overline{}'), c('\\underbrace', 'brace below', '\\underbrace{}_{}'), c('\\overbrace', 'brace above', '\\overbrace{}^{}'),
  c('\\sin'), c('\\cos'), c('\\tan'), c('\\arcsin'), c('\\arccos'), c('\\arctan'), c('\\sinh'), c('\\cosh'), c('\\tanh'), c('\\exp'), c('\\ln', 'logarithm'), c('\\log', 'logarithm'), c('\\min'), c('\\max'), c('\\sup'), c('\\inf'), c('\\det'), c('\\dim'), c('\\ker'),
  c('\\hbar', 'planck'), c('\\ell', 'length'), c('\\Re', 'real part'), c('\\Im', 'imaginary part'), c('\\dagger', 'adjoint'), c('\\top', 'transpose'), c('\\perp', 'orthogonal'), c('\\parallel', 'parallel'), c('\\angle', 'angle'), c('\\circ', 'degree compose'),
  c('\\dots', 'ellipsis'), c('\\cdots', 'ellipsis'), c('\\vdots', 'ellipsis'), c('\\ddots', 'ellipsis'),
  c('\\langle', 'bracket'), c('\\rangle', 'bracket'), c('\\lfloor', 'floor'), c('\\rfloor', 'floor'), c('\\lceil', 'ceiling'), c('\\rceil', 'ceiling'), c('\\|', 'norm'),
  c('\\left( \\right)', 'large brackets parentheses', '\\left( {} \\right)'),
  c('\\left[ \\right]', 'large brackets', '\\left[ {} \\right]'),
  c('\\pmatrix', 'matrix', '\\begin{pmatrix} {} & {} \\\\ {} & {} \\end{pmatrix}'),
  c('\\bmatrix', 'matrix', '\\begin{bmatrix} {} & {} \\\\ {} & {} \\end{bmatrix}'),
  c('\\cases', 'piecewise', '\\begin{cases} {} & {} \\\\ {} & {} \\end{cases}'),
  c('\\aligned', 'several lines align', '\\begin{aligned} {} &= {} \\\\ &= {} \\end{aligned}'),
  c('\\quad', 'space'), c('\\,', 'thin space'),
];

/** Buttons above the field, for writing without a keyboard. `show` is LaTeX too. */
export const SYMBOLS: { label: string; items: { show: string; insert: string; name: string }[] }[] = [
  {
    label: 'Structures',
    items: [
      { show: '\\frac{a}{b}', insert: '\\frac{}{}', name: 'Fraction' },
      { show: 'x^{n}', insert: '^{}', name: 'Superscript' },
      { show: 'x_{n}', insert: '_{}', name: 'Subscript' },
      { show: '\\sqrt{x}', insert: '\\sqrt{}', name: 'Square root' },
      { show: '\\sum', insert: '\\sum_{}^{}', name: 'Sum' },
      { show: '\\int', insert: '\\int_{}^{}', name: 'Integral' },
      { show: '\\lim', insert: '\\lim_{}', name: 'Limit' },
      { show: '(\\,)', insert: '\\left( {} \\right)', name: 'Large brackets' },
      { show: '\\left(\\begin{smallmatrix}a&b\\\\c&d\\end{smallmatrix}\\right)', insert: '\\begin{pmatrix} {} & {} \\\\ {} & {} \\end{pmatrix}', name: 'Matrix' },
      { show: '\\vec{v}', insert: '\\vec{}', name: 'Vector' },
      { show: '\\text{ab}', insert: '\\text{}', name: 'Words' },
    ],
  },
  {
    label: 'Greek',
    items: 'alpha beta gamma delta varepsilon theta lambda mu nu pi rho sigma tau varphi chi psi omega Gamma Delta Theta Lambda Sigma Phi Psi Omega'
      .split(' ')
      .map((name) => ({ show: `\\${name}`, insert: `\\${name}`, name })),
  },
  {
    label: 'Relations',
    items: [
      ['=', '='], ['\\neq', 'not equal'], ['\\approx', 'about equal'], ['\\leq', 'at most'], ['\\geq', 'at least'], ['\\propto', 'proportional'], ['\\sim', 'similar'],
      ['\\cdot', 'dot'], ['\\times', 'times'], ['\\pm', 'plus or minus'], ['\\to', 'arrow'], ['\\Rightarrow', 'implies'], ['\\Leftrightarrow', 'equivalent'],
      ['\\in', 'element of'], ['\\subset', 'subset'], ['\\cup', 'union'], ['\\cap', 'intersection'], ['\\forall', 'for all'], ['\\exists', 'exists'],
      ['\\partial', 'partial'], ['\\nabla', 'nabla'], ['\\infty', 'infinity'], ['\\hbar', 'h bar'], ['\\mathbb{R}', 'real numbers'], ['\\dots', 'dots'],
    ].map(([insert, name]) => ({ show: insert!, insert: insert!, name: name! })),
  },
];
