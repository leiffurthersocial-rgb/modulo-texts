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

describe('when things go wrong', () => {
  test('writing in a document that was deleted in another window brings it back', async () => {
    const { id } = await store.create(saved('A'));
    await store.remove(id);
    await store.save(id, saved('B'), 1);
    expect((await store.list()).map((d) => d.title)).toEqual(['B']);
  });

  test('a database connection closed by the browser is opened again', async () => {
    const { id } = await store.create(saved('A'));
    store.close();
    expect(await store.save(id, saved('B'), 1)).toBe(2);
    store.close();
    expect((await store.list()).map((d) => d.title)).toEqual(['B']);
  });

  test('a clock that was wrong for a while doesn’t stop or delete versions', async () => {
    const { id } = await store.create(saved('v1'));
    for (let i = 1; i < 5; i++) {
      await store.save(id, saved(`v${i + 1}`), i);
      clock += 11 * 60_000;
    }
    const right = clock;
    clock += 400 * 24 * HOUR;
    await store.save(id, saved('v6'), 5);
    expect((await store.versions(id)).length).toBeGreaterThanOrEqual(3);
    clock = right + 11 * 60_000;
    await store.save(id, saved('v7'), 6);
    clock += 11 * 60_000;
    await store.save(id, saved('v8'), 7);
    expect((await store.versions(id)).map((v) => v.title)).toContain('v7');
  });
});

describe('earlier versions', () => {
  test('the current text can be kept at any time, but not twice', async () => {
    const { id } = await store.create(saved('A'));
    await store.save(id, saved('B'), 1);
    clock += 1000;
    await store.keepVersion(id, saved('C'));
    await store.keepVersion(id, saved('C'));
    expect((await store.versions(id)).map((v) => v.title)).toEqual(['C', 'A']);
  });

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

  test('the bytes of a stored image never change', async () => {
    await store.addAsset(asset);
    await store.addAsset({ ...asset, bytes: new Uint8Array([9]) });
    expect((await store.assets(['img'])).get('img')!.bytes).toEqual(asset.bytes);
  });

  test('stay while a draft needs them or a document is open', async () => {
    await store.addAsset(asset);
    await store.addAsset({ ...asset, id: 'undo' });
    clock += 48 * HOUR;
    const drafts = [saved('draft', [figure('f', 'img', '')])];
    await store.cleanUp({ drafts, open: true });
    expect((await store.assets(['img', 'undo'])).size).toBe(2);
    await store.cleanUp({ drafts, open: false });
    expect([...(await store.assets(['img', 'undo'])).keys()]).toEqual(['img']);
  });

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
