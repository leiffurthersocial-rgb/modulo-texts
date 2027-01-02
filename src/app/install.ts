/** What Chrome and Edge offer to a page that can be installed. Other browsers only do it from their own menus. */
interface InstallEvent extends Event {
  prompt: () => Promise<unknown>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

const listeners = new Set<() => void>();
let offer: InstallEvent | null = null;

function set(next: InstallEvent | null): void {
  offer = next;
  for (const listener of listeners) listener();
}

/** Listens from the start, because the browser offers it only once. */
export function offerInstall(): void {
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    set(event as InstallEvent);
  });
  window.addEventListener('appinstalled', () => set(null));
}

export const installation = {
  subscribe: (listener: () => void) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
  isOffered: () => offer !== null,
  /** An offer can be used once. */
  ask: async () => {
    const event = offer;
    set(null);
    await event?.prompt();
  },
};
