import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { emptyDocument, serializeDocument, type SavedDocument } from '../schema/document';
import { Autosave, recoverDraft, type DraftStorage, type SaveState } from './autosave';
import { ConflictError } from './store';

const draft = (text: string): SavedDocument => ({ ...serializeDocument(emptyDocument()), bibliography: text });
class Memory implements DraftStorage {
  data = new Map<string, string>();
  full = false;
  getItem = (key: string) => this.data.get(key) ?? null;
  removeItem = (key: string) => void this.data.delete(key);
  setItem(key: string, value: string) {
    if (this.full) throw new DOMException('full', 'QuotaExceededError');
    this.data.set(key, value);
  }
}

function setup(save: (saved: SavedDocument, revision: number) => Promise<number> = async (_s, r) => r + 1) {
  const calls: string[] = [];
  const states: SaveState[] = [];
  const drafts = new Memory();
  const autosave = new Autosave({
    id: 'doc', revision: 1, drafts,
    save: (saved, revision) => { calls.push(saved.bibliography); return save(saved, revision); },
    onState: (state) => states.push(state),
  });
  return { autosave, calls, states, drafts };
}

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

describe('autosave', () => {
  test('saves shortly after typing stops, once', async () => {
    const { autosave, calls, states } = setup();
    autosave.changed(() => draft('a'));
    await vi.advanceTimersByTimeAsync(200);
    autosave.changed(() => draft('ab'));
    await vi.advanceTimersByTimeAsync(600);
    expect(calls).toEqual(['ab']);
    expect(states.at(-1)).toEqual({ kind: 'saved' });
  });

  test('saves during long stretches of typing too', async () => {
    const { autosave, calls } = setup();
    for (let i = 0; i < 30; i++) {
      autosave.changed(() => draft(String(i)));
      await vi.advanceTimersByTimeAsync(100);
    }
    expect(calls.length).toBeGreaterThanOrEqual(1);
  });

  test('a change made while saving is saved next, with the new revision', async () => {
    const seen: number[] = [];
    let finish = () => {};
    const { autosave, calls } = setup((_s, r) => { seen.push(r); return new Promise((done) => (finish = () => done(r + 1))); });
    autosave.changed(() => draft('1'));
    await vi.advanceTimersByTimeAsync(600);
    autosave.changed(() => draft('2'));
    await vi.advanceTimersByTimeAsync(3000);
    expect(calls).toEqual(['1']);
    finish();
    await vi.advanceTimersByTimeAsync(600);
    expect(calls).toEqual(['1', '2']);
    expect(seen).toEqual([1, 2]);
  });

  test('a failed save is reported and tried again until it works', async () => {
    let broken = true;
    const { autosave, calls, states } = setup(async (_s, r) => { if (broken) throw new Error('disk full'); return r + 1; });
    autosave.changed(() => draft('a'));
    await vi.advanceTimersByTimeAsync(600);
    expect(states.at(-1)).toEqual({ kind: 'failed', message: 'disk full' });
    broken = false;
    await vi.advanceTimersByTimeAsync(10_000);
    expect(states.at(-1)).toEqual({ kind: 'saved' });
    expect(calls.at(-1)).toBe('a');
  });

  test('a conflict stops saving instead of overwriting', async () => {
    const { autosave, calls, states } = setup(async () => { throw new ConflictError(); });
    autosave.changed(() => draft('a'));
    await vi.advanceTimersByTimeAsync(60_000);
    expect(states.at(-1)).toEqual({ kind: 'conflict' });
    expect(calls).toHaveLength(1);
  });
});

describe('when the page goes away', () => {
  test('unsaved text is written down at once and removed after a proper save', async () => {
    const { autosave, drafts } = setup();
    autosave.changed(() => draft('last words'));
    autosave.leaving();
    expect(recoverDraft(drafts, 'doc', 1)?.bibliography).toBe('last words');
    await vi.advanceTimersByTimeAsync(10);
    expect(drafts.data.size).toBe(0);
  });

  test('nothing is written when everything is saved', () => {
    const { autosave, drafts } = setup();
    autosave.leaving();
    expect(drafts.data.size).toBe(0);
  });

  test('a draft older than the saved document is ignored and removed', () => {
    const drafts = new Memory();
    drafts.setItem('modulo-draft-doc', JSON.stringify({ revision: 1, saved: draft('old') }));
    expect(recoverDraft(drafts, 'doc', 2)).toBeNull();
    expect(drafts.data.size).toBe(0);
  });

  test('a full or broken draft space never stops the normal save', async () => {
    const { autosave, drafts, calls } = setup();
    drafts.full = true;
    autosave.changed(() => draft('x'));
    expect(() => autosave.leaving()).not.toThrow();
    await vi.advanceTimersByTimeAsync(10);
    expect(calls).toEqual(['x']);
    drafts.full = false;
    drafts.setItem('modulo-draft-doc', '{half');
    expect(recoverDraft(drafts, 'doc', 1)).toBeNull();
  });
});
