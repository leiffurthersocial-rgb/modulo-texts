import { APP_LANGUAGES, deviceLanguage, setAppLanguage, type AppLanguage } from '../i18n';
import { useSyncExternalStore } from 'react';
import { normalizeSettings, type DocumentSettings } from '../schema/settings';
import { local } from '../storage/local';

/** What is set for this device, not for one document. */
export interface Preferences {
  appearance: 'auto' | 'light' | 'dark';
  /** The language of menus, settings and messages. */
  appLanguage: AppLanguage;
  /** How large the page is drawn on screen. */
  zoom: number;
  spelling: boolean;
  /** Turn straight quotes and hyphens into proper ones while typing. */
  typography: boolean;
  /** What new documents start with, as it was last chosen. */
  usual: Partial<Pick<DocumentSettings, 'language' | 'paper' | 'citationStyle'>>;
}

const KEY = 'modulo-preferences';
/** From before there were other preferences. */
const OLD_ZOOM = 'modulo-zoom';

function usualFrom(given: unknown): Preferences['usual'] {
  if (typeof given !== 'object' || !given) return {};
  const settings = normalizeSettings(given);
  const chosen: Record<string, unknown> = {};
  // Only what was chosen. Everything else follows the language of the app and what the app starts with.
  for (const key of ['language', 'paper', 'citationStyle'] as const) if ((given as Record<string, unknown>)[key] !== undefined && (key === 'language' || settings[key] === (given as Record<string, unknown>)[key])) chosen[key] = settings[key];
  return chosen;
}

export function readPreferences(stored: string | null, oldZoom: string | null = null): Preferences {
  let given: Record<string, unknown> = {};
  try {
    const value: unknown = JSON.parse(stored ?? '{}');
    if (typeof value === 'object' && value) given = value as Record<string, unknown>;
  } catch { /* Damaged. The usual ones are used. */ }
  const zoom = Number(given.zoom ?? oldZoom);
  return {
    appearance: given.appearance === 'light' || given.appearance === 'dark' ? given.appearance : 'auto',
    appLanguage: typeof given.appLanguage === 'string' && Object.hasOwn(APP_LANGUAGES, given.appLanguage) ? (given.appLanguage as AppLanguage) : deviceLanguage(),
    zoom: zoom >= 0.5 && zoom <= 3 ? zoom : 1.2,
    spelling: given.spelling !== false,
    typography: given.typography !== false,
    usual: usualFrom(given.usual),
  };
}

let current = readPreferences(local.getItem(KEY), local.getItem(OLD_ZOOM));
setAppLanguage(current.appLanguage);
const listeners = new Set<() => void>();

export const preferences = {
  get: () => current,
  set(change: Partial<Preferences>): void {
    current = { ...current, ...change };
    setAppLanguage(current.appLanguage);
    try { local.setItem(KEY, JSON.stringify(current)); } catch { /* They just aren't remembered. */ }
    applyAppearance();
    for (const listener of listeners) listener();
  },
  subscribe(listener: () => void): () => void {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
};

export const usePreferences = (): Preferences => useSyncExternalStore(preferences.subscribe, preferences.get);

/** All colours are written for light and dark, and follow this. */
export function applyAppearance(): void {
  const { appearance } = current;
  document.documentElement.style.colorScheme = appearance === 'auto' ? '' : appearance;
  for (const meta of document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')) {
    const isLight = meta.dataset.scheme === 'light';
    meta.media = appearance === 'auto' ? `(prefers-color-scheme: ${isLight ? 'light' : 'dark'})` : (appearance === 'light') === isLight ? 'all' : 'not all';
  }
}
