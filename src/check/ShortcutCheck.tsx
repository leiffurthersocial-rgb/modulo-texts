import { useEffect, useLayoutEffect, useState } from 'react';
import type { Report } from './CheckPage';
import { shortcutName } from './shortcuts';

const WANTED = [
  'Cmd+K', 'Cmd+/', 'Cmd+B', 'Cmd+I', 'Cmd+U', 'Cmd+E', 'Cmd+S', 'Cmd+F', 'Cmd+P', 'Cmd+.',
  'Cmd+Z', 'Cmd+Shift+Z', 'Cmd+Shift+M', 'Cmd+Shift+7', 'Cmd+Option+1', 'Cmd+Option+2', 'Cmd+Enter',
];

export function ShortcutCheck({ report }: { report: Report }) {
  const [arrived, setArrived] = useState<string[]>([]);

  // Layout effect: listening must start no later than the list becomes visible.
  useLayoutEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      const name = shortcutName(event);
      if (!name || !WANTED.includes(name)) return;
      event.preventDefault();
      setArrived((before) => (before.includes(name) ? before : [...before, name]));
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    const missing = WANTED.filter((name) => !arrived.includes(name));
    report('Shortcuts that arrived', arrived.join(', ') || 'none yet');
    report('Shortcuts not seen', missing.join(', ') || 'none');
  }, [arrived]);

  return (
    <section>
      <h2>2. Keyboard shortcuts</h2>
      <p>
        With your keyboard attached, press each one. It turns green when it arrives. If Safari does something itself, such
        as opening a search box, tell me which one.
      </p>
      <ul className="keys">
        {WANTED.map((name) => (
          <li key={name} data-testid={`shortcut-${name}`} data-arrived={arrived.includes(name)}>
            {name.replaceAll('+', ' ')}
            {arrived.includes(name) && <span aria-label="arrived"> ✓</span>}
          </li>
        ))}
      </ul>
    </section>
  );
}
