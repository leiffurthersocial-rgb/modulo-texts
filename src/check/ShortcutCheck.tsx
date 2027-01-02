import { useEffect, useLayoutEffect, useState } from 'react';
import type { Report } from './CheckPage';
import { shortcutName, TESTED } from './shortcuts';

export function ShortcutCheck({ report }: { report: Report }) {
  const [arrived, setArrived] = useState<string[]>([]);
  const [others, setOthers] = useState<string[]>([]);

  // Layout effect: listening must start no later than the list becomes visible.
  useLayoutEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      const name = shortcutName(event);
      if (!name) return;
      if (!TESTED.includes(name)) return setOthers((before) => (before.includes(name) ? before : [...before, name]));
      event.preventDefault();
      setArrived((before) => (before.includes(name) ? before : [...before, name]));
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    const missing = TESTED.filter((name) => !arrived.includes(name));
    report('Shortcuts that arrived', arrived.join(', ') || 'none yet');
    report('Shortcuts not seen', missing.join(', ') || 'none');
    if (others.length) report('Other shortcuts that arrived', others.join(', '));
  }, [arrived, others]);

  return (
    <section>
      <h2>3. Keyboard shortcuts</h2>
      <p>
        With your keyboard attached, tap the typing field of check 4 below, type a letter, then press each one. It turns green when it arrives. If Safari does something itself, such
        as opening a search box, tell me which one.
      </p>
      <ul className="keys">
        {TESTED.map((name) => (
          <li key={name} data-testid={`shortcut-${name}`} data-arrived={arrived.includes(name)}>
            {name.replaceAll('+', ' ')}
            {arrived.includes(name) && <span aria-label="arrived"> ✓</span>}
          </li>
        ))}
      </ul>
    </section>
  );
}
