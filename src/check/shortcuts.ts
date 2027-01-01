type KeyPress = Pick<KeyboardEvent, 'code' | 'metaKey' | 'ctrlKey' | 'altKey' | 'shiftKey'>;

const SYMBOLS: Record<string, string> = {
  Slash: '/', Comma: ',', Period: '.', Backslash: '\\', Equal: '=', Minus: '-', Semicolon: ';',
};

/**
 * Names a shortcut by its physical key, e.g. "Cmd+Shift+Z". With Option held, `event.key` is a
 * special character on many layouts, so it can't be used. Plain typing returns null.
 */
export function shortcutName(event: KeyPress): string | null {
  if (!event.metaKey && !event.ctrlKey && !event.altKey) return null;
  if (/^(Meta|Control|Alt|Shift|OS)/.test(event.code)) return null;
  const key = SYMBOLS[event.code] ?? event.code.replace(/^(Key|Digit)/, '');
  return [
    event.metaKey && 'Cmd',
    event.ctrlKey && 'Ctrl',
    event.altKey && 'Option',
    event.shiftKey && 'Shift',
    key,
  ].filter(Boolean).join('+');
}
