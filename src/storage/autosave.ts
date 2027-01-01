import type { SavedDocument } from '../schema/document';
import type { DraftStorage } from './local';
import { ConflictError } from './store';

export type { DraftStorage } from './local';

export type SaveState =
  | { kind: 'saved' }
  | { kind: 'saving' }
  | { kind: 'failed'; message: string }
  | { kind: 'conflict' };

interface Options {
  id: string;
  revision: number;
  save: (saved: SavedDocument, revision: number) => Promise<number>;
  drafts: DraftStorage;
  onState: (state: SaveState) => void;
  /** Drafts whose text is in this document now. They are removed once it is saved. */
  adopted?: string[];
}

type Read = () => SavedDocument;

const AFTER_TYPING = 500;
const AT_LATEST = 2000;
const RETRY = 3000;
const PREFIX = 'modulo-draft-';

/**
 * Saves a document shortly after every change.
 *
 * When the page is hidden or closed, a database save may not finish in time, above all on an iPad. So text
 * that isn't safely in the database yet is also written to a small synchronous store (a "draft"), which is
 * read back the next time the document opens. The same happens when a save fails, and after a conflict.
 */
export class Autosave {
  private pending: Read | null = null;
  /** What the save under way contains. Until it completes, this text isn't safe either. */
  private saving: Read | null = null;
  private running: Promise<void> | null = null;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private waitingSince = 0;
  private revision: number;
  private mode: 'saving' | 'conflict' | 'stopped' = 'saving';
  /** What the draft contains. Every window has its own, so they can't overwrite each other's. */
  private drafted: Read | null = null;
  private readonly key: string;
  private adopted: string[];

  constructor(private readonly options: Options) {
    this.revision = options.revision;
    this.adopted = options.adopted ?? [];
    this.key = `${PREFIX}${options.id}-${Math.random().toString(36).slice(2, 10)}`;
  }

  /** `read` is only called when it's time to save, so typing stays fast. */
  changed(read: Read): void {
    if (this.mode === 'stopped') return;
    if (!this.pending) this.waitingSince = Date.now();
    if (!this.pending && this.mode === 'saving') this.options.onState({ kind: 'saving' });
    this.pending = read;
    this.schedule(Math.min(AFTER_TYPING, Math.max(0, this.waitingSince + AT_LATEST - Date.now())));
  }

  /** Saves everything now. Resolves when the text is safe or the save has failed. */
  async flush(): Promise<void> {
    while (this.running) await this.running;
    if (this.pending && this.mode === 'saving') await this.run();
  }

  /** Call when the page is hidden or closing. Returns false if there is text that isn't safe anywhere. */
  leaving(): boolean {
    const unsafe = this.pending ?? this.saving;
    if (!unsafe) return true;
    const safe = this.drafted === unsafe || (this.mode !== 'stopped' && this.writeDraft(unsafe));
    if (this.mode === 'saving') void this.flush();
    return safe;
  }

  /** Stops saving, for example when another window takes over. */
  stop(): void {
    this.mode = 'stopped';
    clearTimeout(this.timer);
  }

  /** Stops, and forgets what isn't saved because it was put somewhere else. */
  discard(): void {
    this.stop();
    this.pending = this.saving = null;
    this.removeDraft();
  }

  private writeDraft(read: Read): boolean {
    // If an older text is being saved right now, that may or may not complete. This one is newer than either outcome.
    const bases = this.mode === 'conflict' ? [] : this.saving && this.saving !== read ? [this.revision, this.revision + 1] : [this.revision];
    try {
      this.options.drafts.setItem(this.key, JSON.stringify({ bases, at: Date.now(), saved: read() }));
      this.drafted = read;
      return true;
    } catch {
      // Too large, or storage is switched off.
      return false;
    }
  }

  private removeDraft(): void {
    if (this.drafted) this.options.drafts.removeItem(this.key);
    this.drafted = null;
  }

  private schedule(delay: number): void {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      if (this.mode === 'conflict') {
        if (this.pending) this.writeDraft(this.pending);
        this.waitingSince = Date.now();
      } else if (!this.running) void this.run();
    }, delay);
  }

  private run(): Promise<void> {
    clearTimeout(this.timer);
    this.running = this.saveOnce().finally(() => (this.running = null));
    return this.running;
  }

  private async saveOnce(): Promise<void> {
    const read = this.pending!;
    this.pending = null;
    this.saving = read;
    try {
      this.revision = await this.options.save(read(), this.revision);
    } catch (error) {
      if (!this.saving) return; // Discarded in the meantime.
      this.pending ??= read;
      this.saving = null;
      if (error instanceof ConflictError) {
        if (this.mode === 'saving') this.mode = 'conflict';
        clearTimeout(this.timer);
        this.writeDraft(this.pending);
        this.options.onState({ kind: 'conflict' });
        return;
      }
      this.writeDraft(this.pending);
      this.options.onState({ kind: 'failed', message: error instanceof Error ? error.message : String(error) });
      if (this.mode === 'saving') this.schedule(RETRY);
      return;
    }
    this.saving = null;
    for (const key of this.adopted) this.options.drafts.removeItem(key);
    this.adopted = [];
    if (this.pending) {
      if (this.drafted !== this.pending) this.removeDraft();
      if (this.mode !== 'saving') return;
      this.waitingSince = Date.now();
      this.schedule(AFTER_TYPING);
      return;
    }
    this.removeDraft();
    this.options.onState({ kind: 'saved' });
  }
}

export interface Draft {
  key: string;
  at: number;
  saved: SavedDocument;
  /** True if it continues the saved document. Otherwise the document has changed in another way since. */
  fits: boolean;
}

/** Text of a document that was written down but, as far as we know, never made it into the database. Newest first. */
export function findDrafts(drafts: DraftStorage, id: string, revision: number): Draft[] {
  return drafts.keys().filter((key) => key.startsWith(`${PREFIX}${id}-`)).flatMap((key) => {
    try {
      const { bases, at, saved } = JSON.parse(drafts.getItem(key)!) as { bases?: unknown; at?: unknown; saved?: SavedDocument };
      if (!saved) return [];
      return [{ key, at: typeof at === 'number' ? at : 0, saved, fits: Array.isArray(bases) && bases.includes(revision) }];
    } catch {
      return [];
    }
  }).sort((a, b) => b.at - a.at);
}

/** Ties a draft to the one revision it was opened with, so that it can never replace anything saved after that. */
export function adoptDraft(drafts: DraftStorage, { key, at, saved }: Draft, revision: number): void {
  try {
    drafts.setItem(key, JSON.stringify({ bases: [revision], at, saved }));
  } catch {
    // It stays as it was.
  }
}

/** Everything in the draft space, for finding out which images are still needed. */
export function allDrafts(drafts: DraftStorage): unknown[] {
  return drafts.keys().filter((key) => key.startsWith(PREFIX)).flatMap((key) => {
    try { return [JSON.parse(drafts.getItem(key)!) as unknown]; } catch { return []; }
  });
}
