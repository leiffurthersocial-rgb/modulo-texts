import { expect, test } from 'vitest';
import { RunLog } from './runLog';

function memoryStorage() {
  const data = new Map<string, string>();
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
    removeItem: (key: string) => void data.delete(key),
  };
}

test('a run cut off by a crash is visible after reloading', () => {
  const storage = memoryStorage();
  const log = new RunLog(storage);
  log.start(20);
  log.step(1, 'compile 1');
  log.step(7, 'compile 7');
  expect(new RunLog(storage).interrupted()).toEqual({ done: 7, total: 20, note: 'compile 7' });
});

test('a finished run is not reported as interrupted', () => {
  const storage = memoryStorage();
  const log = new RunLog(storage);
  log.start(2);
  log.step(2, 'last');
  log.finish();
  expect(new RunLog(storage).interrupted()).toBeNull();
});

test('unreadable saved data is ignored', () => {
  const storage = memoryStorage();
  new RunLog(storage).start(1);
  storage.setItem('modulo-check-run', '{broken');
  expect(new RunLog(storage).interrupted()).toBeNull();
});
