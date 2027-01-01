import type { SavedDocument } from '../schema/document';
import { ConflictError } from './store';

export type SaveState =
  | { kind: 'saved' }
  | { kind: 'saving' }
  | { kind: 'failed'; message: string }
  | { kind: 'conflict' };

export type DraftStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

interface Options {
  id: string;
  revision: number;
  save: (saved: SavedDocument, revision: number) => Promise<number>;
  drafts: DraftStorage;
  onState: (state: SaveState) => void;
}

const AFTER_TYPING = 500;
const AT_LATEST = 2000;
const RETRY = 3000;
const draftKey = (id: string) => `modulo-draft-${id}`;

/**
 * Saves a document shortly after every change.
 *
 * When the page is hidden or closed, a database save may not finish in time, above all on an iPad. So the
 * text is also written to a small synchronous store, which is read back the next time the document opens.
 */
export class Autosave {
  private pending: (() => SavedDocument) | null = null;
  private running: Promise<void> | null = null;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private waitingSince = 0;
  private revision: number;
  private stopped = false;
  private hasDraft = false;

  constructor(private readonly options: Options) {
    this.revision = options.revision;
  }

  /** `read` is only called when it's time to save, so typing stays fast. */
  changed(read: () => SavedDocument): void {
    if (this.stopped) return;
    if (!this.pending) {
      this.waitingSince = Date.now();
      this.options.onState({ kind: 'saving' });
    }
    this.pending = read;
    this.schedule(Math.min(AFTER_TYPING, Math.max(0, this.waitingSince + AT_LATEST - Date.now())));
  }

  /** Saves everything now. Resolves when the text is safe or the save has failed. */
  async flush(): Promise<void> {
    while (this.running) await this.running;
    if (this.pending && !this.stopped) await this.run();
  }

  /** Call when the page is hidden or closing. */
  leaving(): void {
    if (!this.pending || this.stopped) return;
    // If a save is under way it may or may not complete, and this text is newer than either outcome.
    const bases = this.running ? [this.revision, this.revision + 1] : [this.revision];
    try {
      this.options.drafts.setItem(draftKey(this.options.id), JSON.stringify({ bases, saved: this.pending() }));
      this.hasDraft = true;
    } catch {
      // Too large, or storage is switched off. The save below is then the only one.
    }
    void this.flush();
  }

  /** Stops saving, for example when another window takes over. */
  stop(): void {
    this.stopped = true;
    clearTimeout(this.timer);
  }

  private schedule(delay: number): void {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      if (!this.running) void this.run();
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
    try {
      this.revision = await this.options.save(read(), this.revision);
    } catch (error) {
      if (error instanceof ConflictError) {
        this.stop();
        this.options.onState({ kind: 'conflict' });
        return;
      }
      this.pending ??= read;
      this.options.onState({ kind: 'failed', message: error instanceof Error ? error.message : String(error) });
      if (!this.stopped) this.schedule(RETRY);
      return;
    }
    if (this.pending) {
      this.waitingSince = Date.now();
      this.schedule(AFTER_TYPING);
      return;
    }
    if (this.hasDraft) {
      this.options.drafts.removeItem(draftKey(this.options.id));
      this.hasDraft = false;
    }
    this.options.onState({ kind: 'saved' });
  }
}

/** Text that was written down while the page was closing and never made it into the database. */
export function recoverDraft(drafts: DraftStorage, id: string, revision: number): SavedDocument | null {
  const key = draftKey(id);
  try {
    const text = drafts.getItem(key);
    if (text === null) return null;
    const draft = JSON.parse(text) as { bases?: unknown; saved?: SavedDocument };
    if (Array.isArray(draft.bases) && draft.bases.includes(revision) && draft.saved) return draft.saved;
    drafts.removeItem(key);
  } catch {
    // Unreadable. Nothing to recover.
  }
  return null;
}
