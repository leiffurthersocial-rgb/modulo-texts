import { local } from './local';

const KEY = 'modulo-places';
const KEEP = 60;

function read(): [string, number][] {
  try {
    const value: unknown = JSON.parse(local.getItem(KEY) ?? '[]');
    return Array.isArray(value) ? value.filter((entry): entry is [string, number] => Array.isArray(entry) && typeof entry[0] === 'string' && Number.isInteger(entry[1])) : [];
  } catch {
    return [];
  }
}

/** Where the cursor was in each document, to go on from there. Only for this device. */
export const places = {
  get: (id: string): number => Math.max(1, read().find(([each]) => each === id)?.[1] ?? 1),
  set(id: string, pos: number): void {
    try {
      local.setItem(KEY, JSON.stringify([[id, pos], ...read().filter(([each]) => each !== id)].slice(0, KEEP)));
    } catch { /* Then the document opens at its start. */ }
  },
};
