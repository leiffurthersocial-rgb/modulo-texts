/** Names that are read as a command when they are typed without a backslash. Short ones such as "mu" could be a product. */
export const GREEK: readonly string[] = ['alpha', 'beta', 'gamma', 'delta', 'epsilon', 'varepsilon', 'zeta', 'eta', 'theta', 'vartheta', 'iota', 'kappa', 'lambda', 'pi', 'rho', 'sigma', 'tau', 'upsilon', 'phi', 'varphi', 'chi', 'psi', 'omega', 'Gamma', 'Delta', 'Theta', 'Lambda', 'Sigma', 'Upsilon', 'Phi', 'Psi', 'Omega'];
const FUNCTIONS = ['sin', 'cos', 'tan', 'cot', 'sinh', 'cosh', 'tanh', 'arcsin', 'arccos', 'arctan', 'log', 'ln', 'exp', 'lim', 'max', 'min', 'sup', 'inf', 'det', 'sum', 'prod', 'int'];
const SIGN_NAMES = ['approx', 'times', 'cdot', 'equiv', 'propto', 'neq', 'leq', 'geq', 'forall', 'exists'];
const NAMES = new Map([...GREEK, ...FUNCTIONS, ...SIGN_NAMES, 'infty', 'partial', 'nabla'].map((name) => [name, `\\${name}`]).concat([['infinity', '\\infty']]) as [string, string][]);
/** "vec(F)" and the like. The round brackets go away. */
const AROUND = new Set(['sqrt', 'vec', 'hat', 'bar', 'dot', 'ddot', 'tilde']);
const SIGNS: [string, string][] = [['<=', '\\le'], ['>=', '\\ge'], ['->', '\\to'], ['+-', '\\pm']];
/** Commands whose text is not mathematics. */
const PLAIN = /^\\(?:text\w*|mathrm|mathbf|mathsf|mathtt|mathit|mbox|operatorname|begin|end|label|tag|ref|eqref|color|ce|pu|href|url|htmlClass|hspace|vspace|phantom)\*?/;

/** Where the bracket that opens at "from" is closed, or -1. */
function closing(text: string, from: number, open = '(', close = ')'): number {
  for (let i = from, depth = 0; i < text.length; i++) {
    if (text[i] === '\\') i++;
    else if (text[i] === open) depth++;
    else if (text[i] === close && --depth === 0) return i;
  }
  return -1;
}

/**
 * LaTeX for a formula typed the way Word takes it: "2 pi sqrt(l/g)", "x^10", "(a+b)/(c+d)". LaTeX itself stays as it is.
 * Only what makes no sense as LaTeX is changed: nobody means s times q times r times t.
 */
export function fromWords(typed: string): string {
  // These mean something in LaTeX as well, so they are left alone as soon as there is a command.
  const isSimple = !typed.includes('\\');
  return read(typed, isSimple);
}

function read(text: string, isSimple: boolean): string {
  let out = '';
  // A command directly before a letter needs a space.
  const command = (name: string, next: string | undefined) => `${name}${next && /[a-zA-Z0-9]/.test(next) ? ' ' : ''}`;
  for (let i = 0; i < text.length; ) {
    const rest = text.slice(i);
    const c = text[i]!;
    if (c === '\\') {
      const plain = PLAIN.exec(rest)?.[0];
      let end = i + (plain ?? /^\\(?:[a-zA-Z]+|[^]?)/.exec(rest)![0]).length;
      while (plain && text[end] === '{') {
        const close = closing(text, end, '{', '}');
        if (close < 0) return out + text.slice(i);
        end = close + 1;
      }
      out += text.slice(i, end);
      i = end;
      continue;
    }
    const word = /^[a-zA-Z]+/.exec(rest)?.[0];
    if (word) {
      const open = i + word.length;
      const close = AROUND.has(word) && text[open] === '(' ? closing(text, open) : -1;
      if (close > 0) {
        out += `\\${word}{${read(text.slice(open + 1, close), isSimple)}}`;
        i = close + 1;
      } else {
        const name = NAMES.get(word);
        out += name ? command(name, text[open]) : word;
        i = open;
      }
      continue;
    }
    if (c === '√') {
      const close = text[i + 1] === '(' ? closing(text, i + 1) : -1;
      const under = close > 0 ? text.slice(i + 2, close) : /^√(\d+|[a-zA-Z])/.exec(rest)?.[1];
      if (under !== undefined) {
        out += `\\sqrt{${read(under, isSimple)}}`;
        i = close > 0 ? close + 1 : i + 1 + under.length;
        continue;
      }
    }
    if (c === '^' || c === '_') {
      const number = /^.(-\d+|\d{2,})/.exec(rest)?.[1];
      // "T_max" is a name, not the largest of something. In braces it is LaTeX already.
      const [all, inBraces, word] = /^.(?:(\{[a-zA-Z]+\})|\(?([a-zA-Z]+)\)?)/.exec(rest) ?? [];
      if (inBraces || (word && FUNCTIONS.includes(word) && /^.(\w+|\(\w+\))$/.test(all!))) {
        out += inBraces ? all! : `${c}{\\text{${word}}}`;
        i += all!.length;
        continue;
      }
      const close = text[i + 1] === '(' ? closing(text, i + 1) : -1;
      if (number || close > 0) {
        out += `${c}{${number ?? read(text.slice(i + 2, close), isSimple)}}`;
        i = number ? i + 1 + number.length : close + 1;
        continue;
      }
      // Whatever comes next belongs to it, as in "x^*".
      if (text[i + 1] === '*') {
        out += `${c}*`;
        i += 2;
        continue;
      }
    }
    // "3+-2" is a sum. With a space or nothing before it, it is a sign.
    const sign = SIGNS.find(([name]) => rest.startsWith(name) && (name !== '+-' || /(?:^|\s)$/.test(out))) ?? (rest.startsWith('!=') && /\s$/.test(out) ? (['!=', '\\ne'] as const) : undefined);
    if (sign) {
      out += command(sign[1], text[i + 2]);
      i += 2;
      continue;
    }
    if (c === '*' && isSimple && /[\w)}\]\s]$/.test(out)) {
      out += command('\\cdot', text[i + 1]);
      i++;
      continue;
    }
    if (c === '(' && isSimple && !/[a-zA-Z0-9)}\]^_]$/.test(out)) {
      const close = closing(text, i);
      const end = close > 0 && text.startsWith('/(', close + 1) ? closing(text, close + 2) : -1;
      if (end > 0) {
        out += `\\frac{${read(text.slice(i + 1, close), isSimple)}}{${read(text.slice(close + 3, end), isSimple)}}`;
        i = end + 1;
        continue;
      }
    }
    out += c;
    i++;
  }
  return out;
}
