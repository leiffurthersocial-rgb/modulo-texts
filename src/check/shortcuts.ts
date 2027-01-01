type KeyPress = Pick<KeyboardEvent, 'key' | 'code' | 'metaKey' | 'ctrlKey' | 'altKey' | 'shiftKey'>;

const SYMBOLS: Record<string, string> = {
  Slash: '/', Comma: ',', Period: '.', Backslash: '\\', Equal: '=', Minus: '-', Semicolon: ';',
};

/**
 * Names a shortcut, e.g. "Cmd+Shift+Z". Letters count by what they say, as Z and Y change places on German
 * keyboards. With Option held, `event.key` is a special character, and with Shift it may be another sign, so
 * there the physical key counts. Plain typing returns null.
 */
export function shortcutName(event: KeyPress): string | null {
  if (!event.metaKey && !event.ctrlKey && !event.altKey) return null;
  if (/^(Meta|Control|Alt|Shift|OS)/.test(event.code)) return null;
  const says = !event.altKey && /^[!-~]$/.test(event.key) && (!event.shiftKey || /[a-z]/i.test(event.key));
  const key = says ? event.key.toUpperCase() : SYMBOLS[event.code] ?? event.code.replace(/^(Key|Digit)/, '');
  return [
    event.metaKey && 'Cmd',
    event.ctrlKey && 'Ctrl',
    event.altKey && 'Option',
    event.shiftKey && 'Shift',
    key,
  ].filter(Boolean).join('+');
}
