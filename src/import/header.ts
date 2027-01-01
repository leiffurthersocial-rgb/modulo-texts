/** Reads the lines between two rows of dashes at the top of a text: `name: value`, as far as documents need it. */
export function readHeader(text: string): { header: Map<string, string>; body: string } {
  const header = new Map<string, string>();
  const lines = text.split('\n');
  const end = lines.findIndex((line, i) => i > 0 && /^(---|\.\.\.)\s*$/.test(line));
  if (lines[0]?.trim() !== '---' || end < 0) return { header, body: text };
  const unquoted = (value: string) => /^(["'])([^]*)\1$/.exec(value)?.[2]?.replace(/\\(["\\])/g, '$1') ?? value;
  for (let i = 1; i < end; i++) {
    const match = /^([A-Za-z][\w-]*)\s*:\s*(.*)$/.exec(lines[i]!);
    if (!match) continue;
    const more: string[] = [];
    while (i + 1 < end && (/^\s+\S|^\s*-\s/.test(lines[i + 1]!) || (!lines[i + 1]!.trim() && more.length + match[2]!.length > 0))) more.push(lines[++i]!);
    const first = match[2]!.trim();
    const isList = more.length > 0 && more.every((line) => !line.trim() || /^\s*-\s/.test(line));
    const rest = isList ? more.filter((line) => line.trim()).map((line) => unquoted(line.replace(/^\s*-\s+/, '').trim())).join(', ') : more.map((line) => line.trim()).join('\n').trim();
    const inList = /^\[(.*)\]$/.exec(first)?.[1];
    const value = inList !== undefined ? inList.split(',').map((part) => unquoted(part.trim())).join(', ') : /^[|>][+-]?$/.test(first) ? rest : unquoted([first, rest].filter(Boolean).join('\n'));
    header.set(match[1]!.toLowerCase().replace(/[-_]/g, ''), value);
  }
  return { header, body: lines.slice(end + 1).join('\n') };
}
