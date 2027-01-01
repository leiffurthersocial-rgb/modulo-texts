/** The characters the given font files have, read from their `cmap` tables. */
export function coveredCharacters(fonts: readonly Uint8Array[]): Set<number> {
  const covered = new Set<number>();
  for (const font of fonts) {
    const view = new DataView(font.buffer, font.byteOffset, font.byteLength);
    let cmap = 0;
    for (let i = 0; i < view.getUint16(4); i++) if (view.getUint32(12 + 16 * i) === 0x636d6170) cmap = view.getUint32(12 + 16 * i + 8);
    if (!cmap) continue;
    for (let i = 0; i < view.getUint16(cmap + 2); i++) {
      const table = cmap + view.getUint32(cmap + 4 + 8 * i + 4);
      const format = view.getUint16(table);
      if (format === 12) {
        for (let g = 0; g < view.getUint32(table + 12); g++) {
          const at = table + 16 + 12 * g;
          for (let c = view.getUint32(at); c <= view.getUint32(at + 4); c++) covered.add(c);
        }
      } else if (format === 4) {
        const length = view.getUint16(table + 6);
        for (let s = 0; s < length; s += 2) {
          const end = view.getUint16(table + 14 + s);
          const start = view.getUint16(table + 16 + length + s);
          for (let c = start; c <= end && c !== 0xffff; c++) covered.add(c);
        }
      }
    }
  }
  return covered;
}

const INVISIBLE = /[\p{White_Space}\p{Default_Ignorable_Code_Point}\p{Cc}]/u;

/** Which characters of some texts can't be printed, each once. */
export function missingCharacters(texts: readonly string[], covered: ReadonlySet<number>): string[] {
  const missing = new Set<string>();
  const has = (text: string) => [...text].every((c) => covered.has(c.codePointAt(0)!) || INVISIBLE.test(c));
  for (const char of new Set(texts.flatMap((text) => [...new Set(text.normalize('NFC'))]))) {
    if (char > '\u007f' && !has(char) && !has(char.normalize('NFD'))) missing.add(char);
  }
  return [...missing];
}
