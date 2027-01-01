import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { emptyDocument, serializeDocument, type SavedDocument } from '../schema/document';
import { Autosave, adoptDraft, findDrafts, type DraftStorage, type SaveState } from './autosave';
import { ConflictError } from './store';

const draft = (text: string): SavedDocument => ({ ...serializeDocument(emptyDocument()), bibliography: text });
class Memory implements DraftStorage {
  data = new Map<string, string>();
  full = false;
  keys = () => [...this.data.keys()];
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

/** What opening the document at this revision would bring back. */
const recovered = (drafts: DraftStorage, revision: number) => findDrafts(drafts, 'doc', revision).find((d) => d.fits)?.saved.bibliography;
const forever = () => new Promise<number>(() => {});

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
    expect(autosave.leaving()).toBe(true);
    expect(recovered(drafts, 1)).toBe('last words');
    await vi.advanceTimersByTimeAsync(10);
    expect(drafts.data.size).toBe(0);
  });

  test('nothing is written when everything is saved', () => {
    const { autosave, drafts } = setup();
    expect(autosave.leaving()).toBe(true);
    expect(drafts.data.size).toBe(0);
  });

  test('text that is being saved at that moment is written down too', async () => {
    const { autosave, drafts } = setup(forever);
    autosave.changed(() => draft('precious'));
    await vi.advanceTimersByTimeAsync(600);
    autosave.leaving();
    expect(recovered(drafts, 1)).toBe('precious');
  });

  test('text typed during a save is found again whether or not that save completed', async () => {
    const { autosave, drafts } = setup(forever);
    autosave.changed(() => draft('one'));
    await vi.advanceTimersByTimeAsync(600);
    autosave.changed(() => draft('one two'));
    autosave.leaving();
    expect(recovered(drafts, 1)).toBe('one two');
    expect(recovered(drafts, 2)).toBe('one two');
  });

  test('a failed save leaves the text in the draft space at once, without waiting for the page to hide', async () => {
    const { autosave, drafts } = setup(() => Promise.reject(new Error('disk')));
    autosave.changed(() => draft('a'));
    await vi.advanceTimersByTimeAsync(600);
    expect(recovered(drafts, 1)).toBe('a');
  });

  test('after a conflict, everything typed is still written down', async () => {
    const { autosave, drafts, calls } = setup(() => Promise.reject(new ConflictError()));
    autosave.changed(() => draft('a'));
    await vi.advanceTimersByTimeAsync(600);
    autosave.changed(() => draft('a b'));
    await vi.advanceTimersByTimeAsync(600);
    expect(findDrafts(drafts, 'doc', 1)).toMatchObject([{ fits: false, saved: draft('a b') }]);
    autosave.changed(() => draft('a b c'));
    expect(autosave.leaving()).toBe(true);
    expect(findDrafts(drafts, 'doc', 1)[0]!.saved.bibliography).toBe('a b c');
    expect(calls).toEqual(['a']);
    autosave.discard();
    expect(drafts.data.size).toBe(0);
  });

  test('says when the text is safe nowhere', async () => {
    const { autosave, drafts } = setup(() => Promise.reject(new Error('disk')));
    drafts.full = true;
    autosave.changed(() => draft('a'));
    expect(autosave.leaving()).toBe(false);
    await autosave.flush();
    autosave.stop();
    expect(autosave.leaving()).toBe(false);
  });

  test('two windows keep separate drafts of the same document', () => {
    const { autosave, drafts } = setup(forever);
    const other = new Autosave({ id: 'doc', revision: 1, drafts, save: forever, onState() {} });
    autosave.changed(() => draft('mine'));
    autosave.leaving();
    vi.advanceTimersByTime(5);
    other.changed(() => draft('theirs'));
    other.leaving();
    expect(findDrafts(drafts, 'doc', 1).map((d) => d.saved.bibliography)).toEqual(['theirs', 'mine']);
    expect(findDrafts(drafts, 'do', 1)).toEqual([]);
  });

  test('a recovered draft can’t replace what is written after it', async () => {
    const drafts = new Memory();
    drafts.setItem('modulo-draft-doc-x', JSON.stringify({ bases: [5, 6], at: 1, saved: draft('two') }));
    adoptDraft(drafts, findDrafts(drafts, 'doc', 5)[0]!, 5);
    expect(recovered(drafts, 5)).toBe('two');
    expect(recovered(drafts, 6)).toBeUndefined();
    const autosave = new Autosave({ id: 'doc', revision: 5, drafts, save: async (_s, r) => r + 1, onState() {}, adopted: ['modulo-draft-doc-x'] });
    autosave.changed(() => draft('two and three'));
    await vi.advanceTimersByTimeAsync(600);
    expect(drafts.data.size).toBe(0);
  });

  test('a full or broken draft space never stops the normal save', async () => {
    const { autosave, drafts, calls } = setup();
    drafts.full = true;
    autosave.changed(() => draft('x'));
    expect(() => autosave.leaving()).not.toThrow();
    await vi.advanceTimersByTimeAsync(10);
    expect(calls).toEqual(['x']);
    expect(autosave.leaving()).toBe(true);
    drafts.full = false;
    drafts.setItem('modulo-draft-doc-y', '{half');
    expect(findDrafts(drafts, 'doc', 1)).toEqual([]);
  });
});
