import { registerSW } from 'virtual:pwa-register';
import { storeEngine } from '../export/typst/download';
import { ENGINE_URLS } from '../export/typst/urls';

const listeners = new Set<() => void>();
let update: (() => void) | null = null;

/** Lets the library offer a new version. */
export const updates = {
  subscribe: (listener: () => void) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
  get: () => update,
};

/**
 * Stores the app on the device. The PDF engine (about 11 MB to download) follows once the app is at rest,
 * so that a PDF can also be made without a connection.
 */
export function workOffline(): void {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
  const install = registerSW({
    onNeedRefresh: () => {
      update = () => void install(true);
      for (const listener of listeners) listener();
    },
  });
  void navigator.serviceWorker.ready.then(() => setTimeout(() => {
    // No connection, or no space: it is tried again at the next start.
    storeEngine(ENGINE_URLS).catch(() => {});
  }, 4000));
}
