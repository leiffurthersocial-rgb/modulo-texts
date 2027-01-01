/** Small, synchronous storage for a few settings and for text that must be written down at once. */
export interface DraftStorage {
  getItem(key: string): string | null;
  /** Throws when there is no space. */
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
  keys(): string[];
}

/** The browser's own storage. Reading never fails, also where the browser has switched it off. */
export const local: DraftStorage = {
  getItem: (key) => {
    try { return localStorage.getItem(key); } catch { return null; }
  },
  setItem: (key, value) => localStorage.setItem(key, value),
  removeItem: (key) => {
    try { localStorage.removeItem(key); } catch { /* switched off */ }
  },
  keys: () => {
    try { return Object.keys(localStorage); } catch { return []; }
  },
};
