import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { engineFile } from './download';

const stored = new Map<string, Response>();
let fetched: string[];
let failures: number;

beforeEach(() => {
  stored.clear();
  fetched = [];
  failures = 0;
  const queues = new Map<string, Promise<unknown>>();
  vi.stubGlobal('navigator', {
    locks: {
      request: (name: string, work: () => Promise<unknown>) => {
        const turn = (queues.get(name) ?? Promise.resolve()).catch(() => {}).then(work);
        queues.set(name, turn);
        return turn;
      },
    },
  });
  vi.stubGlobal('caches', {
    open: async () => ({ match: async (url: string) => stored.get(url)?.clone(), put: async (url: string, response: Response) => void stored.set(url, response) }),
  });
  vi.stubGlobal('fetch', async (url: string) => {
    fetched.push(url);
    await new Promise((done) => setTimeout(done, 5));
    if (failures-- > 0) throw new TypeError('Failed to fetch');
    return url.includes('missing') ? new Response('', { status: 404 }) : new Response(new Uint8Array([1, 2, 3]));
  });
});
afterEach(() => vi.unstubAllGlobals());

test('a file wanted twice at once is downloaded once', async () => {
  const files = await Promise.all([engineFile('/a'), engineFile('/a'), engineFile('/b')]);
  expect(files.map((file) => [...file])).toEqual([[1, 2, 3], [1, 2, 3], [1, 2, 3]]);
  expect(fetched.sort()).toEqual(['/a', '/b']);
});

test('a dropped connection is tried again once', async () => {
  failures = 1;
  expect([...(await engineFile('/a'))]).toEqual([1, 2, 3]);
  failures = 2;
  await expect(engineFile('/b')).rejects.toThrow('connection');
});

test('a missing file is reported and not stored', async () => {
  await expect(engineFile('/missing')).rejects.toThrow('could not be downloaded');
  expect(stored.size).toBe(0);
});

test('works where nothing can be stored', async () => {
  vi.stubGlobal('caches', undefined);
  vi.stubGlobal('navigator', {});
  expect([...(await engineFile('/a'))]).toEqual([1, 2, 3]);
});
