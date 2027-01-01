import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, test } from 'vitest';
import { doc, figure, n, p } from '../schema/build';
import { serializeDocument } from '../schema/document';
import { DEFAULT_SETTINGS } from '../schema/settings';
import { ConflictError, Store, versionsToDrop } from './store';

const saved = (text: string, extra: ReturnType<typeof p>[] = []) =>
  serializeDocument({ body: doc(n('title', null, text), p('one two three'), ...extra), settings: DEFAULT_SETTINGS, bibliography: '' });

let clock = 0;
let store: Store;
const HOUR = 3_600_000;
beforeEach(async () => {
  globalThis.indexedDB = new IDBFactory();
  clock = Date.UTC(2027, 0, 1);
  store = await Store.open(() => clock);
});

describe('documents', () => {
  test('what is saved comes back, also after reopening', async () => {
    const { id } = await store.create(saved('First'));
    await store.save(id, saved('Second'), 1);
    store.close();
    const again = await Store.open(() => clock);
    const loaded = await again.load(id);
    expect(loaded!.saved).toEqual(saved('Second'));
    expect(loaded!.revision).toBe(2);
  });

  test('the list shows title, length and date, newest first, without the contents', async () => {
    const a = await store.create(saved('A'));
    clock += HOUR;
    await store.create(saved('B'));
    clock += HOUR;
    await store.save(a.id, saved('A2'), 1);
    const list = await store.list();
    expect(list.map((d) => d.title)).toEqual(['A2', 'B']);
    expect(list[0]!.words).toBe(4);
    expect(list[0]!.updatedAt).toBe(clock);
    expect(list[0]).not.toHaveProperty('saved');
  });

  test('a save based on an old revision is refused and changes nothing', async () => {
    const { id } = await store.create(saved('A'));
    await store.save(id, saved('B'), 1);
    await expect(store.save(id, saved('C'), 1)).rejects.toThrow(ConflictError);
    expect((await store.load(id))!.saved).toEqual(saved('B'));
  });

  test('deleted documents wait in the bin for 30 days', async () => {
    const { id } = await store.create(saved('A'));
    await store.remove(id);
    expect(await store.list()).toEqual([]);
    expect((await store.listRemoved()).map((d) => d.title)).toEqual(['A']);
    await store.restore(id);
    expect(await store.list()).toHaveLength(1);
    await store.remove(id);
    clock += 31 * 24 * HOUR;
    await store.cleanUp();
    expect(await store.listRemoved()).toEqual([]);
    expect(await store.load(id)).toBeUndefined();
  });
});

describe('earlier versions', () => {
  test('a version is kept when editing starts and then every ten minutes', async () => {
    const { id } = await store.create(saved('v1'));
    await store.save(id, saved('v2'), 1);
    clock += 60_000;
    await store.save(id, saved('v3'), 2);
    clock += 10 * 60_000;
    await store.save(id, saved('v4'), 3);
    const versions = await store.versions(id);
    expect(versions.map((v) => v.title)).toEqual(['v3', 'v1']);
    expect((await store.loadVersion(versions[1]!.key))!.saved).toEqual(saved('v1'));
  });

  test('old versions thin out: everything from today, then one a day for a month', () => {
    const now = 100 * 24 * HOUR;
    const times = [0.1, 0.2, 2.1, 2.2, 2.3, 10, 45].map((days) => now - days * 24 * HOUR);
    const dropped = versionsToDrop(times.map((at, key) => ({ key, at })), now);
    expect(dropped).toEqual([3, 4, 6]);
  });
});

describe('images', () => {
  const asset = { id: 'img', bytes: new Uint8Array([1, 2]), type: 'image/png', width: 1, height: 1 };

  test('are kept while a document or version uses them, then cleaned up', async () => {
    await store.addAsset(asset);
    await store.addAsset({ ...asset, id: 'unused' });
    const { id } = await store.create(saved('A', [figure('f', 'img', '')]));
    expect((await store.assets(['img', 'nope'])).get('img')!.bytes).toEqual(asset.bytes);
    await store.cleanUp();
    expect((await store.assets(['unused'])).size).toBe(1);
    clock += 25 * HOUR;
    await store.cleanUp();
    expect((await store.assets(['unused'])).size).toBe(0);
    expect((await store.assets(['img'])).size).toBe(1);
    await store.remove(id);
    clock += 31 * 24 * HOUR;
    await store.cleanUp();
    expect((await store.assets(['img'])).size).toBe(0);
  });
});
