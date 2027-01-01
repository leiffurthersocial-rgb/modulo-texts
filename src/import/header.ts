export interface Header {
  /** Values by their name in small letters, without hyphens. */
  values: Map<string, string>;
  /** The names as they were written. */
  names: Map<string, string>;
  body: string;
}

const KEY = /^([A-Za-z][\w-]*)\s*:(?:\s+(.*)|\s*)$/;
const INDENTED = /^\s+\S|^\s*-\s/;
const END = /^(---|\.\.\.)\s*$/;
const plain = (name: string) => name.toLowerCase().replace(/[-_]/g, '');

/**
 * Reads the lines between two rows of dashes at the top of a text: `name: value`, as far as documents need it.
 * Nothing may get lost when the second row is missing or a line isn't indented, so what can't be part of the header is text.
 */
export function readHeader(text: string, known: ReadonlySet<string>): Header {
  const values = new Map<string, string>();
  const names = new Map<string, string>();
  const lines = text.split('\n');
  const from = lines.findIndex((line, i) => i > 0 && line.trim());
  if (lines[0]?.trim() !== '---' || from < 0 || !KEY.test(lines[from]!)) return { values, names, body: text };
  const marked = lines.findIndex((line, i) => i > 0 && END.test(line));
  const end = marked < 0 ? lines.length : marked;
  const isHeader = (start: number) => marked > 0 && lines.slice(start, end).every((line) => !line.trim() || KEY.test(line) || INDENTED.test(line));
  const unquoted = (value: string) => /^(["'])([^]*)\1$/.exec(value)?.[2]?.replace(/\\(["\\])/g, '$1') ?? value;

  let i = 1;
  let body = marked < 0 ? lines.length : end + 1;
  while (i < end) {
    const line = lines[i]!;
    if (!line.trim() || (line.startsWith('#') && isHeader(i + 1))) {
      i++;
      continue;
    }
    const match = KEY.exec(line);
    // After an empty line, a line such as "Note: …" may be the first one of the text.
    if (!match || (!lines[i - 1]!.trim() && !known.has(plain(match[1]!)) && !isHeader(i))) {
      body = i;
      break;
    }
    const first = (match[2] ?? '').trim();
    const isLong = plain(match[1]!) === 'abstract';
    const more: string[] = [];
    for (i++; i < end; i++) {
      const next = lines[i]!;
      if (INDENTED.test(next)) more.push(next);
      else if (!next.trim()) {
        const after = lines.slice(i, end).find((other) => other.trim());
        if (after === undefined || !(INDENTED.test(after) || (isLong && marked > 0 && !KEY.test(after) && !/^#{1,6}\s/.test(after)))) break;
        more.push(next);
      } else if (KEY.test(next) || /^#{1,6}\s/.test(next)) break;
      else more.push(next);
    }
    const items = more.filter((other) => other.trim());
    const isList = !first && items.length > 0 && items.every((other) => /^\s*-\s/.test(other));
    const depth = Math.min(...items.map((other) => other.length - other.trimStart().length));
    const rest = isList && !isLong ? items.map((other) => unquoted(other.replace(/^\s*-\s+/, '').trim())).join(', ') : more.map((other) => other.slice(Math.min(depth, other.length))).join('\n').trim();
    const inList = /^\[(.*)\]$/.exec(first)?.[1];
    const value = inList !== undefined ? inList.split(',').map((part) => unquoted(part.trim())).join(', ') : /^[|>][+-]?$/.test(first) ? rest : unquoted([first, rest].filter(Boolean).join('\n'));
    values.set(plain(match[1]!), value);
    names.set(plain(match[1]!), match[1]!);
  }
  return { values, names, body: lines.slice(body).join('\n') };
}
