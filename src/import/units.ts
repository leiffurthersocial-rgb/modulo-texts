/** Units of the LaTeX package siunitx, with the names they have there. */
const UNITS: Record<string, string> = {
  metre: 'm', meter: 'm', second: 's', gram: 'g', kilogram: 'kg', ampere: 'A', kelvin: 'K', mole: 'mol', candela: 'cd', hertz: 'Hz', newton: 'N', pascal: 'Pa', joule: 'J', watt: 'W',
  coulomb: 'C', volt: 'V', farad: 'F', ohm: 'Ω', siemens: 'S', weber: 'Wb', tesla: 'T', henry: 'H', lumen: 'lm', lux: 'lx', becquerel: 'Bq', gray: 'Gy', sievert: 'Sv', katal: 'kat',
  celsius: '°C', degreeCelsius: '°C', degree: '°', percent: '%', litre: 'L', liter: 'L', minute: 'min', hour: 'h', day: 'd', hectare: 'ha', tonne: 't', bar: 'bar', electronvolt: 'eV', dalton: 'Da',
  decibel: 'dB', angstrom: 'Å', radian: 'rad', steradian: 'sr', arcminute: '′', arcsecond: '″', astronomicalunit: 'au',
  // The short ones.
  m: 'm', cm: 'cm', mm: 'mm', um: 'µm', nm: 'nm', km: 'km', s: 's', ms: 'ms', us: 'µs', ns: 'ns', g: 'g', kg: 'kg', mg: 'mg', ug: 'µg', K: 'K', A: 'A', mA: 'mA', V: 'V', mV: 'mV', kV: 'kV', N: 'N', kN: 'kN', J: 'J', kJ: 'kJ',
  W: 'W', kW: 'kW', MW: 'MW', Pa: 'Pa', kPa: 'kPa', MPa: 'MPa', Hz: 'Hz', kHz: 'kHz', MHz: 'MHz', GHz: 'GHz', eV: 'eV', keV: 'keV', MeV: 'MeV', mol: 'mol', mmol: 'mmol', L: 'L', mL: 'mL', ml: 'mL', l: 'L', uL: 'µL', h: 'h', dB: 'dB',
};
const PREFIXES: Record<string, string> = { nano: 'n', pico: 'p', femto: 'f', micro: 'µ', milli: 'm', centi: 'c', deci: 'd', deca: 'da', hecto: 'h', kilo: 'k', mega: 'M', giga: 'G', tera: 'T', peta: 'P' };
const POWERS: Record<string, number> = { squared: 2, cubed: 3 };
const BEFORE: Record<string, number> = { square: 2, cubic: 3 };

interface Part {
  sign: string;
  power: string;
}

/** Null if there is something in it that isn't known. */
function parse(unit: string): Part[] | null {
  const parts: Part[] = [];
  if (!unit.includes('\\')) {
    for (const piece of unit.split(/[.~\s]+/).filter(Boolean)) {
      const match = /^([^^_{}]+)(?:\^\{?(-?\d+)\}?)?$/.exec(piece);
      if (!match) return null;
      parts.push({ sign: match[1]!, power: match[2] ?? '' });
    }
    return parts;
  }
  let prefix = '';
  let below = false;
  let next = 1;
  for (const [all, name, inside] of unit.matchAll(/\\([a-zA-Z]+|%)(?:\{([^{}]*)\})?|[^\s\\.~]+/g)) {
    const last = parts.at(-1);
    if (!name) parts.push({ sign: all, power: '' });
    else if (name === 'per') below = true;
    else if (PREFIXES[name]) prefix = PREFIXES[name];
    else if (BEFORE[name]) next = BEFORE[name];
    else if (POWERS[name] || name === 'tothe') {
      if (!last) return null;
      last.power = `${last.power.startsWith('-') ? '-' : ''}${POWERS[name] ?? inside}`;
    } else if (UNITS[name] || name === '%') {
      parts.push({ sign: prefix + (UNITS[name] ?? '%'), power: below ? `-${next}` : next > 1 ? String(next) : '' });
      prefix = '';
      below = false;
      next = 1;
    } else return null;
  }
  return parts;
}

const MATH: Record<string, string> = { '°C': '{}^{\\circ}\\mathrm{C}', '°': '{}^{\\circ}', Ω: '\\Omega', '%': '\\%' };

function written(parts: readonly Part[], inMath: boolean): string {
  if (!inMath) return parts.map(({ sign, power }) => sign + (power && `<sup>${power.replace('-', '−')}</sup>`)).join('\u202f');
  const each = parts.map(({ sign, power }) => ({ sign: MATH[sign] ?? sign.replace('µ', '\\mu ').replace('Ω', '\\Omega '), power: power && `^{${power}}` }));
  return each.length === 1 && MATH[parts[0]!.sign] ? each[0]!.sign + each[0]!.power : `\\mathrm{${each.map(({ sign, power }) => sign + power).join('\\,')}}`;
}

function number(given: string, inMath: boolean): string {
  const match = /^\s*([-+]?[\d.,\s]*(?:\\pm|\+-)?[\d.,\s]*)(?:[eE]([-+]?\d+))?\s*$/.exec(given);
  if (!match) return given.trim();
  const digits = match[1]!.trim().replace(/\s*(?:\\pm|\+-)\s*/, inMath ? ' \\pm ' : '\u202f±\u202f').replace(/^-/, inMath ? '-' : '−');
  const power = match[2]?.replace('+', '');
  if (!power) return digits;
  return inMath ? `${digits && `${digits} \\times `}10^{${power}}` : `${digits && `${digits}\u202f×\u202f`}10<sup>${power.replace('-', '−')}</sup>`;
}

/** How many arguments each command has. */
const COMMANDS: Record<string, number> = { SI: 2, qty: 2, si: 1, unit: 1, num: 1, ang: 1, SIrange: 3, qtyrange: 3, numrange: 2 };

/**
 * Writes numbers and units of siunitx out, as a formula or as text. Commands with units that aren't known stay. `keep`
 * puts a result aside, so that nothing else changes it.
 */
export function units(text: string, inMath: boolean, keep: (text: string) => string = (same) => same): string {
  return text.replace(/\\(SIrange|qtyrange|numrange|SI|qty|si|unit|num|ang)(?![a-zA-Z])\s*(?:\[[^\]]*\])?\s*((?:\{(?:[^{}]|\{[^{}]*\})*\}\s*){1,3})/g, (all, name: string, rest: string) => {
    const given = [...rest.matchAll(/\{((?:[^{}]|\{[^{}]*\})*)\}/g)];
    const count = COMMANDS[name]!;
    if (given.length < count) return all;
    const last = given[count - 1]!;
    const after = rest.slice(last.index + last[0].length);
    const args = given.map(([, inside]) => inside!);
    const range = `${number(args[0]!, inMath)}${inMath ? '\\text{–}' : '–'}${args[1] === undefined ? '' : number(args[1], inMath)}`;
    if (name === 'num') return keep(number(args[0]!, inMath)) + after;
    if (name === 'ang') return keep(number(args[0]!.split(';')[0]!, inMath) + (inMath ? '^{\\circ}' : '°')) + after;
    if (name === 'numrange') return keep(range) + after;
    const parts = parse(args[count - 1]!);
    if (!parts) return all;
    const unit = written(parts, inMath);
    if (count === 1) return keep(unit) + after;
    // A degree sign follows its number directly.
    const space = parts[0]?.sign === '°' ? '' : inMath ? '\\,' : '\u202f';
    return keep((count === 3 ? range : number(args[0]!, inMath)) + space + unit) + after;
  });
}
