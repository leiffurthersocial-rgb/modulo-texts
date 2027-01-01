import 'fake-indexeddb/auto';
import { beforeEach, expect, test, vi } from 'vitest';
import { doc, p } from '../schema/build';
import { emptyDocument, serializeDocument } from '../schema/document';
import { Store } from '../storage/store';
import { DocumentSession } from './session';

const LONG = Array.from({ length: 60 }, (_, i) => p(`Paragraph ${i} of a text that was pasted from somewhere else.`));
let store: Store;
let now = 1_000_000_000_000;
beforeEach(async () => {
  now += 1e9;
  store = await Store.open(() => now);
});
const create = () => store.create(serializeDocument(emptyDocument())).then(({ id }) => id);
const words = async (id: string) => (await store.versions(id)).map((version) => version.words);

test('a text that was pasted and then deleted can be found again', async () => {
  const id = await create();
  const session = await DocumentSession.open(store, id);
  session.setBody(doc(...LONG));
  session.setBody(doc(p()));
  await session.flush();
  await vi.waitFor(async () => expect(Math.max(...(await words(id)))).toBeGreaterThan(500));
  await session.close();
});

test('what a document held when it was opened is kept once it changes', async () => {
  const id = await create();
  const first = await DocumentSession.open(store, id);
  first.setBody(doc(...LONG));
  await first.close();
  now += 60_000;
  const second = await DocumentSession.open(store, id);
  expect(Math.max(...(await words(id)))).toBe(0);
  second.setBody(doc(...LONG, p('more')));
  await second.flush();
  second.setBody(doc(...LONG.slice(0, 40)));
  second.setBody(doc(p('x')));
  await second.close();
  await vi.waitFor(async () => expect((await words(id)).filter((count) => count > 500)).toHaveLength(1));
});

test('opening again and again after a while doesn’t keep the same text twice', async () => {
  const id = await create();
  for (let i = 0; i < 3; i++) {
    now += 3_600_000;
    const session = await DocumentSession.open(store, id);
    session.setBody(doc(...LONG, p(`round ${i}`)));
    await session.close();
  }
  const kept = await Promise.all((await store.versions(id)).map(async ({ key }) => JSON.stringify((await store.loadVersion(key))!.saved)));
  expect(new Set(kept).size).toBe(kept.length);
});
