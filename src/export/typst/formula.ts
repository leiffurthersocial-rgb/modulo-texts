import { katex, readingOptions } from '../../math/katex';

/**
 * Turns LaTeX formulas into Typst. KaTeX reads the formula, as it does in the editor, and this walks over what it
 * read. Anything there is no equivalent for is an error, so that no formula is ever printed wrongly in silence.
 *
 * Spacing follows TeX: every symbol is given the class KaTeX gave it, and Typst then sets the usual distances.
 */
export type TypstFormula = { source: string; tag: string | null } | { error: string };

class Unsupported extends Error {}

type Class = 'ord' | 'op' | 'bin' | 'rel' | 'open' | 'close' | 'punct' | 'inner';
type Style = 'display' | 'text' | 'script';
interface Look {
  bold?: boolean;
  italic?: boolean;
  mono?: boolean;
  sans?: boolean;
}
/** Where a part of a formula is. */
interface Place {
  style: Style;
  font: string;
  look: Look;
  /** Size against the formula's own, where \small and the like have changed it. */
  size?: number;
}
interface Item {
  source: string;
  /** Null for a space, which doesn't count when the distance between its neighbours is worked out. */
  kind: Class | null;
  /** Whether Typst sees the class by itself. */
  natural?: boolean;
  /** Letters of ordinary text. Neighbours are joined. */
  text?: string;
  look?: Look;
  /** The length of a space. */
  space?: string;
}
interface Length {
  number: number;
  unit: string;
}
// KaTeX doesn't publish the types of its syntax tree. The fields used are those of katex/src/types/nodes.ts.
type Node = any;

const CLASS_NAMES: Record<Class, string> = {
  ord: 'normal', op: 'large', bin: 'binary', rel: 'relation', open: 'opening', close: 'closing', punct: 'punctuation', inner: 'normal',
};
const FROM_KATEX: Record<string, Class> = {
  mord: 'ord', mop: 'op', mbin: 'bin', mrel: 'rel', mopen: 'open', mclose: 'close', mpunct: 'punct', minner: 'inner',
};

/** Distances between neighbours in eighteenths of an em, from The TeXbook, chapter 18. Negative ones not in scripts. */
const SPACING: Record<Class, Partial<Record<Class, number>>> = {
  ord: { op: 3, bin: -4, rel: -5, inner: -3 },
  op: { ord: 3, op: 3, rel: -5, inner: -3 },
  bin: { ord: -4, op: -4, open: -4, inner: -4 },
  rel: { ord: -5, op: -5, open: -5, inner: -5 },
  open: {},
  close: { op: 3, bin: -4, rel: -5, inner: -3 },
  punct: { ord: -3, op: -3, rel: -3, open: -3, close: -3, punct: -3, inner: -3 },
  inner: { ord: -3, op: 3, bin: -4, rel: -5, open: -3, punct: -3, inner: -3 },
};

const hex = (text: string) => [...text].map((c) => `\\u{${c.codePointAt(0)!.toString(16)}}`).join('');
const quote = (text: string) => `"${text.replace(/[\\"]/g, '\\$&')}"`;
const round = (n: number) => String(Number(n.toFixed(4)));

const symbols = new Map<string, string>();
/** The character of a command such as \alpha. */
function character(name: string, mode: string): string {
  if (!name.startsWith('\\') && !/^[-*'`]/.test(name)) return name;
  const key = mode + name;
  let found = symbols.get(key);
  if (found === undefined) {
    const html = katex.renderToString(mode === 'text' ? `\\text{${name}}` : name, { output: 'mathml', strict: false, throwOnError: true });
    found = /<m(?:i|o|n|text)[^>]*>([^<]+)</.exec(html)?.[1]?.replace('&#x27;', "'").replace('&lt;', '<').replace('&gt;', '>').replace('&amp;', '&') ?? '';
    if (!found) throw new Unsupported(`${name} can’t be printed`);
    symbols.set(key, found);
  }
  return found;
}

function length({ number, unit }: Length): string {
  const units: Record<string, [number, string]> = {
    em: [1, 'em'], ex: [0.431, 'em'], mu: [1 / 18, 'em'], pt: [1, 'pt'], mm: [1, 'mm'], cm: [1, 'cm'], in: [1, 'in'],
    bp: [1.00375, 'pt'], pc: [12, 'pt'], dd: [1.07, 'pt'], cc: [12.84, 'pt'], nd: [1.067, 'pt'], nc: [12.8, 'pt'], sp: [1 / 65536, 'pt'], px: [0.75, 'pt'],
  };
  const known = units[unit];
  if (!known) throw new Unsupported(`The unit ${unit} can’t be printed`);
  return `${round(number * known[0])}${known[1]}`;
}

const COLOURS: Record<string, string> = {
  black: '#000000', white: '#ffffff', red: '#ff0000', green: '#008000', lime: '#00ff00', blue: '#0000ff', cyan: '#00ffff', aqua: '#00ffff', magenta: '#ff00ff', fuchsia: '#ff00ff',
  yellow: '#ffff00', gray: '#808080', grey: '#808080', darkgray: '#a9a9a9', lightgray: '#d3d3d3', silver: '#c0c0c0', orange: '#ffa500', darkorange: '#ff8c00', purple: '#800080',
  violet: '#ee82ee', indigo: '#4b0082', brown: '#a52a2a', pink: '#ffc0cb', hotpink: '#ff69b4', teal: '#008080', olive: '#808000', navy: '#000080', maroon: '#800000', gold: '#ffd700',
  crimson: '#dc143c', tomato: '#ff6347', coral: '#ff7f50', salmon: '#fa8072', turquoise: '#40e0d0', steelblue: '#4682b4', royalblue: '#4169e1', dodgerblue: '#1e90ff', skyblue: '#87ceeb',
  darkblue: '#00008b', darkgreen: '#006400', darkred: '#8b0000', forestgreen: '#228b22', seagreen: '#2e8b57', slategray: '#708090', chocolate: '#d2691e', firebrick: '#b22222',
};
function colour(name: string): string {
  const value = COLOURS[name.toLowerCase()] ?? name;
  if (!/^#([\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})$/i.test(value)) throw new Unsupported(`The colour “${name}” can’t be printed`);
  return quote(value);
}

const ACCENTS: Record<string, string> = {
  hat: '302', widehat: '302', check: '30c', widecheck: '30c', tilde: '303', widetilde: '303', acute: '301', grave: '300', dot: '307', ddot: '308', breve: '306', bar: '304',
  vec: '20d7', mathring: '30a', overrightarrow: '20d7', overleftarrow: '20d6', overleftrightarrow: '20e1', overleftharpoon: '20d0', overrightharpoon: '20d1',
};
const TEXT_ACCENTS: Record<string, string> = {
  "\\'": '\u0301', '\\`': '\u0300', '\\^': '\u0302', '\\~': '\u0303', '\\=': '\u0304', '\\u': '\u0306', '\\.': '\u0307', '\\"': '\u0308', '\\c': '\u0327', '\\r': '\u030a', '\\H': '\u030b', '\\v': '\u030c',
};
const ARROWS: Record<string, string> = {
  leftarrow: '←', rightarrow: '→', Leftarrow: '⇐', Rightarrow: '⇒', leftrightarrow: '↔', Leftrightarrow: '⇔', hookleftarrow: '↩', hookrightarrow: '↪', mapsto: '↦',
  rightharpoondown: '⇁', rightharpoonup: '⇀', leftharpoondown: '↽', leftharpoonup: '↼', rightleftharpoons: '⇌', leftrightharpoons: '⇋', longequal: '=',
  twoheadrightarrow: '↠', twoheadleftarrow: '↞', rightleftarrows: '⇄',
};
const SIZES = [0.5, 0.6, 0.7, 0.8, 0.9, 1, 1.2, 1.44, 1.728, 2.074, 2.488];
const LOWER_GREEK = /[\u03b1-\u03c9\u03d1\u03d5\u03d6\u03f0\u03f1\u03f5]/;

const smaller = (style: Style): Style => (style === 'display' ? 'text' : 'script');
const ord = (source: string): Item => ({ source, kind: 'ord', natural: true });
const gap = (length: string) => `gap(#{${length}})`;
const space = (length: string): Item => ({ source: '', kind: null, space: length });

/** One letter or digit in a math font. */
function letter(char: string, font: string, slanted: boolean): string {
  const c = hex(char);
  const plain = slanted && /[\u0391-\u03a9]/.test(char) ? `italic(${c})` : c;
  switch (font) {
    case '': case 'mathnormal': return plain;
    // TeX has lowercase Greek only slanted, and bold only through \boldsymbol.
    case 'mathrm': return LOWER_GREEK.test(char) ? plain : `upright(${c})`;
    case 'mathbf': return LOWER_GREEK.test(char) ? plain : !BOLD_LETTERS.test(char) ? `heavy(${c})` : `bold(upright(${c}))`;
    case 'boldsymbol': return `bold(${plain})`;
    case 'mathit': return `italic(${c})`;
    case 'mathbb': return `bb(${c})`;
    case 'mathcal': return `cal(${c})`;
    case 'mathscr': return `scr(${c})`;
    case 'mathfrak': return `frak(${c})`;
    case 'mathsf': return `sans(upright(${c}))`;
    case 'mathsfit': return `sans(italic(${c}))`;
    case 'mathtt': return `mono(${c})`;
    default: throw new Unsupported(`The font ${font} can’t be printed`);
  }
}
const BOLD_LETTERS = /^[A-Za-z\d\u0391-\u03c9\u03d1\u03d5\u03d6\u03f0\u03f1\u03f5∇∂]$/;

function symbol(node: Node, place: Place): Item {
  const char = character(node.text, node.mode);
  if (node.mode === 'text') {
    // TeX writes quotation marks with the characters a typewriter has.
    const text = { '``': '“', "''": '”', '`': '‘', "'": '’', '--': '–', '---': '—' }[node.text as string] ?? char;
    return { source: '', kind: 'ord', natural: true, text, look: place.look };
  }
  const kind: Class = node.type === 'atom' ? node.family : 'ord';
  if (node.text === '\\emptyset') return ord(`"∅\ufe00"`);
  // The dots of the math font are set too tight.
  const dot = { '…': '.', '⋯': '⋅' }[char];
  if (dot) return { source: Array(3).fill(`class("normal",${hex(dot)})`).join('gap(#0.1667em)'), kind };
  if (node.type === 'textord' && /^[A-Za-z]$/.test(char) && !place.font) return ord(`upright(${hex(char)})`);
  if (/^[\p{L}\p{N}∂∇]$/u.test(char) && kind === 'ord') {
    if (place.font === 'boldsymbol' && !BOLD_LETTERS.test(char)) return ord(`heavy(${hex(char)})`);
    return char === '∇' || char === '∂' ? { source: letter(char, place.font, false), kind } : ord(letter(char, place.font, node.type === 'mathord'));
  }
  return { source: place.font === 'boldsymbol' ? `heavy(${hex(char)})` : hex(char), kind };
}

function delimiter(name: string): string {
  const plain = { '<': '⟨', '\\lt': '⟨', '>': '⟩', '\\gt': '⟩' }[name];
  return hex(plain ?? character(name, 'math'));
}

const items = (nodes: Node[], place: Place): Item[] => nodes.flatMap((node, i) => {
  // KaTeX writes "not" as a stroke in front of the relation it crosses out.
  const isStroke = (other?: Node) => other?.type === 'htmlmathml' && other.mathml.length === 1 && other.mathml[0].text === '\u0338';
  if (isStroke(nodes[i - 1])) return [];
  if (isStroke(node)) return [crossedOut(nodes[i + 1], place)];
  return convert(node, place);
});

/** Several symbols as one, for what can only be attached to one. */
const together = (list: Item[], place: Place): Item => (list.length === 1 && list[0]!.kind ? list[0]! : ord(list.length ? `class("normal",${row(list, place)})` : ''));

function crossedOut(node: Node | undefined, place: Place): Item {
  const item = node && together(convert(node, place), place);
  if (!item?.source) throw new Unsupported('\\not needs a symbol after it');
  const char = /^\\u\{([\da-f]+)\}$/.exec(item.source)?.[1];
  const joined = char ? `${String.fromCodePoint(parseInt(char, 16))}\u0338`.normalize('NFC') : '';
  return [...joined].length === 1 ? { source: hex(joined), kind: 'rel' } : { source: `cancel(length:#{100%+.2em},angle:#20deg,${item.source})`, kind: 'rel' };
}

/** A row of symbols, with TeX's distances between them. */
function row(list: Item[], place: Place, before: Class | null = null, after: Class | null = null): string {
  const joined: Item[] = [];
  for (const item of list) {
    const last = joined.at(-1);
    if (item.text !== undefined && last?.text !== undefined && JSON.stringify(item.look) === JSON.stringify(last.look)) last.text += item.text;
    else joined.push({ ...item });
  }
  // A plus or minus with nothing to connect is a sign, not an operation.
  const atoms = joined.filter((item) => item.kind);
  atoms.forEach((item, i) => {
    const previous = i ? atoms[i - 1]!.kind! : before;
    const next = atoms[i + 1]?.kind ?? after;
    if (item.kind === 'bin' && (previous === null || ['bin', 'op', 'rel', 'open', 'punct'].includes(previous))) item.kind = 'ord';
    if (item.kind === 'bin' && (next === null || ['rel', 'close', 'punct'].includes(next))) item.kind = 'ord';
  });

  let out = '';
  let previous: Item | null = null;
  let apart = false;
  // Neighbouring spaces are added up, as Typst only keeps one of them.
  let spaces: string[] = [];
  for (const item of joined) {
    if (!item.kind) {
      if (item.space) spaces.push(item.space);
      else out += item.source;
      apart = true;
      continue;
    }
    if (previous) {
      const distance = SPACING[previous.kind!][item.kind] ?? 0;
      // Typst doesn't know TeX's class of fractions in brackets and dots, and forgets the distance at an explicit space.
      const byHand = apart || previous.kind === 'inner' || item.kind === 'inner';
      const typst = ['inner'].includes(previous.kind!) ? 'ord' : previous.kind!;
      const already = apart ? 0 : SPACING[typst][item.kind === 'inner' ? 'ord' : item.kind] ?? 0;
      const visible = (n: number) => (n < 0 && place.style === 'script' ? 0 : Math.abs(n));
      const missing = visible(distance) - visible(already);
      if (byHand && missing > 0) spaces.push(`${round(missing / 18)}em`);
    }
    if (spaces.length) out += gap(spaces.join('+'));
    spaces = [];
    out += emit(item);
    apart = item.source === '' && item.text === undefined;
    previous = item;
  }
  return spaces.length ? out + gap(spaces.join('+')) : out;
}

function emit(item: Item): string {
  if (item.text !== undefined) {
    // Only the math font has letters without serifs.
    if (item.look?.sans && /^[A-Za-z\d ]+$/.test(item.text)) return `class("normal",${[...item.text].map((c) => (c === ' ' ? 'gap(#0.3em)' : (item.look!.bold ? `bold(sans(upright(${hex(c)})))` : `sans(upright(${hex(c)}))`))).join('')})`;
    const look = Object.entries(item.look ?? {}).filter(([, on]) => on).map(([name]) => `,${name}:#true`).join('');
    return `words(${quote(item.text.normalize('NFC'))}${look})`;
  }
  if (!item.source) return '';
  if (item.natural) return item.source;
  // A class also counts for everything inside, so what is made of several symbols first gets the ordinary one.
  const single = /^\\u\{[\da-f]+\}$/.test(item.source) || item.kind === 'ord' || item.kind === 'inner';
  return `class("${CLASS_NAMES[item.kind!]}",${single ? item.source : `class("normal",${item.source})`})`;
}

/** The content of an argument. It can't be empty, as Typst would take the next argument for it. */
const argument = (node: Node | Node[], place: Place): string => row(items(Array.isArray(node) ? node : node.type === 'ordgroup' ? node.body : [node], place), place) || '#[]';

const inStyle = (source: string, { style }: Place) => (style === 'display' ? `display(${source})` : style === 'script' ? `script(${source})` : source);

const wrapped = (list: Item[], wrap: (source: string) => string): Item[] =>
  list.map((item) => (item.kind && (item.source || item.text !== undefined) ? { kind: item.kind, natural: item.natural, source: wrap(item.text === undefined ? item.source : emit(item)) } : item));

function convert(node: Node, place: Place): Item[] {
  // A box starts again in text style.
  const boxed = (body: Node) => inStyle(argument(body, place), place);
  switch (node.type) {
    case 'mathord': case 'textord': case 'atom':
      return [symbol(node, place)];
    case 'spacing': {
      if (node.text === '\\nobreak' || node.text === '\\allowbreak') return [];
      return node.mode === 'text' ? [{ source: '', kind: 'ord', text: node.text === ' ' ? ' ' : '\u00a0', look: place.look }] : [space('0.25em')];
    }
    case 'kern':
      return [space(length(node.dimension))];
    case 'ordgroup': {
      if (node.semisimple) return items(node.body, place);
      if (node.mode === 'text') return items(node.body, place);
      const list = items(node.body, place);
      if (list.length === 0) return [ord('')];
      if (list.length === 1 && list[0]!.kind) return [{ ...list[0]!, kind: 'ord', natural: list[0]!.natural && list[0]!.kind === 'ord' }];
      return [ord(`class("normal",${row(list, place)})`)];
    }
    case 'mclass': {
      const kind = FROM_KATEX[node.mclass]!;
      const list = items(node.body, place);
      if (list.length === 1 && list[0]!.kind && list[0]!.text === undefined) return [{ ...list[0]!, kind, natural: list[0]!.natural && list[0]!.kind === kind }];
      return [{ source: row(list, place), kind }];
    }
    case 'htmlmathml':
      return items(node.mathml, place);
    case 'html':
      return items(node.body, place);
    case 'text': {
      const font = String(node.font ?? '');
      const look = { ...place.look };
      if (['\\textbf', '\\textmd'].includes(font)) look.bold = font === '\\textbf';
      if (['\\textit', '\\textup', '\\emph'].includes(font)) look.italic = font === '\\emph' ? !look.italic : font === '\\textit';
      if (font === '\\texttt') look.mono = true;
      if (font === '\\textsf') look.sans = true;
      if (font === '\\textrm' || font === '\\textnormal') look.mono = look.sans = false;
      return items(node.body, { ...place, look });
    }
    case 'font':
      return convert(node.body, { ...place, font: node.font });
    case 'styling': {
      const style: Style = node.style === 'scriptscript' ? 'script' : node.style;
      const name = { display: 'display', text: 'inline', script: 'script', scriptscript: 'sscript' }[node.style as string];
      const list = items(node.body, { ...place, style, font: node.resetFont ? '' : place.font });
      return style === place.style && style !== 'script' ? list : wrapped(list, (source) => `${name}(${source})`);
    }
    case 'color':
      return wrapped(items(node.body, place), (source) => `paint(${colour(node.color)},${source})`);
    case 'sizing': {
      const size = SIZES[node.size - 1]!;
      return wrapped(items(node.body, { ...place, size }), (source) => `sized(#${round(size / (place.size ?? 1))}em,${source})`);
    }
    case 'pmb':
      return wrapped(items(node.body, place), (source) => `heavy(${source})`);
    case 'supsub':
      return [scripts(node, place)];
    case 'op': case 'operatorname': case 'horizBrace':
      return [withLimits(node, place)];
    case 'genfrac': {
      const inside = { ...place, style: smaller(place.style) };
      const [above, below] = [argument(node.numer, inside) + (node.continued ? 'strut(#0.85em,#0.35em)' : ''), argument(node.denom, inside)];
      if (node.barSize && node.hasBarLine) throw new Unsupported('Fraction lines of a special thickness can’t be printed');
      let source = node.hasBarLine ? `frac(${above},${below})` : `atop(${above},${below})`;
      if (node.leftDelim === '(' && node.rightDelim === ')' && !node.hasBarLine) source = `binom(${above},${below})`;
      else if (node.leftDelim || node.rightDelim) source = lr(node.leftDelim ?? '.', source, node.rightDelim ?? '.');
      return [ord(source)];
    }
    case 'sqrt': {
      const index = node.index && argument(node.index, { ...place, style: 'script' });
      const body = argument(node.body, place);
      return [ord(index && index !== '#[]' ? `root(${index},${body})` : `sqrt(${body})`)];
    }
    case 'leftright': {
      const source = lr(node.left, row(items(node.body, place), place, 'open', 'close'), node.right);
      // In the text, what stands between growing brackets can't be broken into lines.
      return [{ source: place.style === 'text' && source.length > 400 ? `fitting(${source})` : source, kind: 'inner' }];
    }
    case 'middle':
      return [{ source: node.delim === '.' ? '' : `mid(${delimiter(node.delim)})`, kind: 'ord' }];
    case 'delimsizing': {
      if (node.delim === '.') return [];
      return [{ source: `big(#${[1.2, 1.8, 2.4, 3][node.size - 1]}em,class("opening",${delimiter(node.delim)}))`, kind: FROM_KATEX[node.mclass]! }];
    }
    case 'accent': return [accent(node, place)];
    case 'accentUnder': {
      const base = argument(node.base, place);
      const arrow = { '\\underleftarrow': '←', '\\underrightarrow': '→', '\\underleftrightarrow': '↔' }[node.label as string];
      if (arrow) return [ord(`under(${hex(arrow)},${base})`)];
      if (node.label === '\\undergroup') return [ord(`underparen(${base})`)];
      throw new Unsupported(`${node.label} can’t be printed`);
    }
    case 'overline': return [ord(`overline(${argument(node.body, place)})`)];
    case 'underline': return [ord(`underline(${argument(node.body, place)})`)];
    case 'xArrow': {
      const name = String(node.label).slice(2);
      const arrow = ARROWS[name];
      if (!arrow) throw new Unsupported(`${node.label} can’t be printed`);
      const inside = { ...place, style: 'script' as const };
      return [{ source: `over(${hex(arrow)},${argument(node.body, inside)},${node.below ? argument(node.below, inside) : '#none'})`, kind: 'rel' }];
    }
    case 'enclose': {
      const body = argument(node.body, /box/.test(node.label) ? { ...place, style: 'text' } : place);
      switch (node.label) {
        case '\\cancel': return [ord(`cancel(${body})`)];
        case '\\bcancel': return [ord(`cancel(inverted:#true,${body})`)];
        case '\\xcancel': return [ord(`cancel(cross:#true,${body})`)];
        case '\\sout': return [ord(`cancel(length:#100%,angle:#90deg,${body})`)];
        case '\\fbox': return [ord(`framed(${body})`)];
        case '\\colorbox': return [ord(`framed(fill:#rgb(${colour(node.backgroundColor)}),stroke:#none,${body})`)];
        case '\\fcolorbox': return [ord(`framed(fill:#rgb(${colour(node.backgroundColor)}),stroke:#{.4pt+rgb(${colour(node.borderColor)})},${body})`)];
        default: throw new Unsupported(`${node.label} can’t be printed`);
      }
    }
    case 'hbox': return items(node.body, place);
    case 'phantom': return wrapped(items(node.body, place), (source) => `hidden(${inStyle(source, place)})`);
    case 'vphantom': return [ord(`lap("rlap",hidden(${boxed(node.body)}))`)];
    // Without this, a line may be a little further from the next one. Nothing else changes.
    case 'smash': return convert(node.body, place);
    case 'lap': return [ord(`lap(${quote(String(node.alignment))},${boxed(node.body)})`)];
    case 'vcenter': return convert(node.body, place);
    case 'raisebox': return [ord(`raised(#{${length(node.dy)}},${boxed(node.body)})`)];
    case 'rule': return [ord(`bar(#{${length(node.width)}},#{${length(node.height)}},#{${node.shift ? length(node.shift) : '0pt'}})`)];
    case 'verb': return [{ source: '', kind: 'ord', text: String(node.body), look: { ...place.look, mono: true } }];
    case 'mathchoice': return items(node[place.style], place);
    case 'cr': return node.newLine && node.mode === 'math' ? [{ source: 'strut(#0.84em,#0.36em)\\ strut(#0.84em,#0.36em)', kind: null }] : [];
    case 'array': return [ord(array(node))];
    default: throw new Unsupported(node.type === 'cdlabel' || node.type === 'cdlabelparent' ? 'Diagrams can’t be printed' : `This part of the formula can’t be printed (${node.type})`);
  }
}

/** A formula in plain letters, for places that can't show one, such as the name of a PDF. */
export function formulaText(latex: string): string {
  try {
    const html = katex.renderToString(latex, { ...readingOptions(false), output: 'mathml' });
    const text = html.replace(/<annotation[^]*?<\/annotation>/g, '').replace(/<[^>]+>/g, '').replace(/[\u2061-\u2064]/g, '');
    return text.replace(/&#x27;/g, '’').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&').trim();
  } catch {
    return latex;
  }
}

/** Typst only makes brackets grow that are marked as such. */
const lr = (left: string, body: string, right: string) =>
  `lr(${left === '.' ? 'gap(#0pt)' : `class("opening",${delimiter(left)})`}${body}${right === '.' ? 'gap(#0pt)' : `class("closing",${delimiter(right)})`})`;

function accent(node: Node, place: Place): Item {
  const name = String(node.label);
  if (node.mode === 'text' && TEXT_ACCENTS[name]) {
    const list = items((node.base.type === 'ordgroup' ? node.base.body : [node.base]).map((part: Node) => ({ ...part, mode: 'text' })), place);
    if (list.length !== 1 || list[0]!.text === undefined) throw new Unsupported(`${name} can’t be printed here`);
    return { ...list[0]!, text: (list[0]!.text + TEXT_ACCENTS[name]).normalize('NFC') };
  }
  const base = argument(node.base, place);
  const mark = TEXT_ACCENTS[name];
  if (mark) return ord(`accent(${base},${hex(mark)},size:#0%)`);
  if (name === '\\overgroup') return ord(`overparen(${base})`);
  const code = ACCENTS[name.slice(1)];
  if (!code) throw new Unsupported(`${name} can’t be printed`);
  return ord(`accent(${base},\\u{${code}}${node.isStretchy ? '' : ',size:#0%'})`);
}

function scripts(node: Node, place: Place): Item {
  const inside = { ...place, style: 'script' as const };
  // Primes are already raised, and are set closer than an exponent.
  let above: Node[] = node.sup ? (node.sup.type === 'ordgroup' ? node.sup.body : [node.sup]) : [];
  let primes = 0;
  while (above[primes]?.text === '\\prime') primes++;
  above = above.slice(primes);
  const top = (primes ? `#math.primes(${primes})` : '') + (above.length ? argument(above, inside) : '');
  const bottom = node.sub ? argument(node.sub, inside) : '';
  const base = node.base;
  if (base && ['op', 'operatorname', 'horizBrace'].includes(base.type)) return withLimits(base, place, top, bottom);

  const item = base ? together(convert(base.type === 'ordgroup' && base.body.length === 1 ? base.body[0] : base, place), place) : ord('');
  const source = (item.text !== undefined ? emit(item) : item.source) || '#[]';
  return { source: `attach(${source}${top && `,tr:${top}`}${bottom && `,br:${bottom}`})`, kind: item.kind ?? 'ord', natural: item.natural && item.kind === 'ord' };
}

/** Operators, and braces over or under something, which take what belongs to them above and below. */
function withLimits(node: Node, place: Place, top = '', bottom = ''): Item {
  let source: string;
  let kind: Class = 'op';
  let stacked = Boolean(node.limits);
  const always = Boolean(node.alwaysHandleSupSub);
  if (node.type === 'horizBrace') {
    const kindOf = /brace/.test(node.label) ? 'brace' : /bracket/.test(node.label) ? 'bracket' : 'paren';
    const base = argument(node.base, place);
    const name = `${node.isOver ? 'over' : 'under'}${kindOf}`;
    const label = node.isOver ? top : bottom;
    source = `${name}(${base}${label && `,${label}`})`;
    if (node.isOver) top = '';
    else bottom = '';
    kind = 'ord';
    stacked = true;
  } else if (node.type === 'operatorname') {
    stacked = always;
    const body = items(node.body, { ...place, font: 'mathrm' }).map((item) => ({ ...item, kind: item.kind && 'ord' as const, natural: false, source: item.source.replace('\\u{2212}', '\\u{2d}') }));
    source = `op(${body.every((item) => /^(upright\()?\\u\{[\da-f]+\}\)?$/.test(item.source)) ? body.map((item) => item.source).join('') : row(body, place) || '#[]'})`;
  } else if (node.symbol) source = `class("large",${hex(character(node.name, 'math'))})`;
  else if (node.body) source = node.suppressBaseShift ? row(items(node.body, place), place) || '#[]' : `class("large",class("normal",${row(items(node.body, place), place) || '#[]'}))`;
  else source = `op(${[...String(node.name).slice(1)].map((c) => `upright(${hex(c)})`).join('')})`;

  if (!top && !bottom) return { source, kind, natural: !node.suppressBaseShift };
  if (stacked) {
    // In the text, limits stand beside the operator unless asked for.
    const beside = node.type === 'op' ? !always : node.type === 'operatorname' && !node.limits;
    return { source: `attach(limits(${source}${beside ? ',inline:#false' : ''})${top && `,t:${top}`}${bottom && `,b:${bottom}`})`, kind, natural: !node.suppressBaseShift };
  }
  return { source: `attach(scripts(${source})${top && `,tr:${top}`}${bottom && `,br:${bottom}`})`, kind, natural: true };
}

interface Cells {
  rows: string[][];
  lines: { horizontal: number[]; vertical: number[]; dashed: boolean };
}

/** The cells of a matrix or a set of equations, each with the space around it. */
function cells(node: Node): Cells {
  if (node.colSeparationType === 'CD') throw new Unsupported('Diagrams can’t be printed');
  const small = node.colSeparationType === 'small';
  const columns = Math.max(...node.body.map((r: Node[]) => r.length));
  const specs: Node[] = [];
  const vertical: number[] = [];
  let dashed = false;
  for (const spec of node.cols ?? []) {
    if (spec.type === 'align') specs.push(spec);
    else if (spec.separator === '|' || spec.separator === ':') {
      vertical.push(specs.length);
      dashed ||= spec.separator === ':';
    } else throw new Unsupported('This kind of line between columns can’t be printed');
  }
  const horizontal: number[] = [];
  (node.hLinesBeforeRow as boolean[][]).forEach((lines, r) => {
    if (lines.length) horizontal.push(r);
    dashed ||= lines.some(Boolean);
  });
  const gap = small ? 0.2778 : 0.5;
  const outer = Boolean(node.hskipBeforeAndAfter);
  const rows: string[][] = node.body.map((line: Node[], r: number) => {
    const last = r === node.body.length - 1;
    const extra = node.rowGaps[r] as Length | null;
    // TeX keeps lines apart with an invisible bar of at least this height and depth.
    const depth = [`${round(0.36 * node.arraystretch * (small ? 0.5 : 1))}em`, ...(extra && !last ? [length(extra)] : [])].join('+').replace('+-', '-');
    const strut = `strut(#${round(0.84 * node.arraystretch * (small ? 0.7 : 1))}em,#{${depth}})`;
    return Array.from({ length: columns }, (_, c) => {
      const cell = line[c];
      const spec = specs[c] ?? { align: 'c' };
      const before = c > 0 || outer ? (spec.pregap ?? gap) : 0;
      const after = c < columns - 1 || outer ? (spec.postgap ?? gap) : 0;
      // The braces KaTeX puts around a cell are not the writer's, so they don't make it one symbol.
      const style: Style = cell?.style ?? 'text';
      const wrap = style === 'display' ? 'display' : style === 'text' ? 'inline' : 'script';
      const inside: Place = { style, font: '', look: {} };
      const symbols = cell ? row(items(cell.body.flatMap((part: Node) => (part.type === 'ordgroup' ? part.body : [part])), inside), inside) : '';
      const content = symbols && `${wrap}(${symbols})`;
      // Typst makes cells smaller when the matrix is part of a line of text. The spaces must not shrink with them.
      const fixed = (source: string) => `${small ? 'script' : 'inline'}(${source})`;
      const source = `${c === 0 ? fixed(strut) : ''}${before ? fixed(`gap(#${round(before)}em)`) : ''}${content}${after ? fixed(`gap(#${round(after)}em)`) : ''}`;
      return spec.align === 'l' ? `&${source}` : spec.align === 'r' ? `${source}&` : source || '#[]';
    });
  });
  // Two lines side by side get a narrow column between them. One above the other are printed as one line,
  // because Typst makes every row at least as high as a bracket.
  for (let i = vertical.length - 1; i > 0; i--) {
    if (vertical[i] !== vertical[i - 1]) continue;
    rows.forEach((line) => line.splice(vertical[i]!, 0, 'inline(gap(#0.14em))'));
    for (let j = i; j < vertical.length; j++) vertical[j]!++;
  }
  return { rows, lines: { horizontal, vertical, dashed } };
}

function array(node: Node): string {
  if ((node.tags ?? []).some((tag: unknown) => Array.isArray(tag))) throw new Unsupported('\\tag can only be used for a whole equation');
  const { rows, lines } = cells(node);
  const { horizontal, vertical, dashed } = lines;
  const list = (at: number[]) => `(${at.join(',')},)`;
  const augment = horizontal.length || vertical.length
    ? `,augment:#(${horizontal.length ? `hline:${list(horizontal)},` : ''}${vertical.length ? `vline:${list(vertical)},` : ''}stroke:(thickness:.4pt,cap:"butt"${dashed ? ',dash:"dashed"' : ''}))`
    : '';
  // The space before the semicolon matters: right after "#[]" it would end that, and not the row.
  return `mat(delim:#none,row-gap:#${node.addJot ? '0.3em' : '0pt'},column-gap:#0pt${augment},${rows.map((r) => r.join(',')).join(' ;')})`;
}

function build(latex: string, display: boolean): { source: string; tag: string | null } {
  let tree: Node[] = (katex as Node).__parse(latex, readingOptions(display));
  const place: Place = { style: display ? 'display' : 'text', font: '', look: {} };
  let tag: string | null = null;
  if (tree[0]?.type === 'tag') {
    tag = argument(tree[0].tag, { ...place, style: 'text' });
    tree = tree[0].body;
  }
  const [only] = tree;
  // Equations over several lines can go on over a page break if they aren't inside anything else.
  if (display && tree.length === 1 && only.type === 'array' && only.addJot && /^(align|alignat|gather)$/.test(only.colSeparationType) && !only.hLinesBeforeRow.some((l: boolean[]) => l.length)) {
    const explicit = (only.tags ?? []).filter((t: unknown) => Array.isArray(t));
    if (explicit.length > 1) throw new Unsupported('Only one \\tag can be used in an equation');
    if (explicit.length) tag = argument(explicit[0], { ...place, style: 'text' });
    const { rows } = cells(only);
    const separated = rows.map((r) => r.map((cell, c) => cell.replace(/^#\[\]$/, '').replace(c % 2 ? /^&/ : c < r.length - 1 ? /&$/ : '', '')).join('&'));
    return { source: separated.join('\\ '), tag };
  }
  return { source: row(items(tree, place), place), tag };
}

const cache = new Map<string, TypstFormula>();

export function toTypstFormula(latex: string, display: boolean): TypstFormula {
  const key = (display ? 'd' : 'i') + latex;
  let result = cache.get(key);
  if (!result) {
    try {
      // What the editor can't show, it prints as source, and so does the PDF.
      katex.renderToString(latex, { ...readingOptions(display), output: 'mathml' });
      result = build(latex, display);
    } catch (error) {
      result = { error: error instanceof Error ? error.message.replace(/^KaTeX parse error:\s*/, '') : String(error) };
    }
    if (cache.size > 2000) cache.clear();
    cache.set(key, result);
  }
  return result;
}
