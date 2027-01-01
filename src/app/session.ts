import type { Node } from 'prosemirror-model';
import { emptyDocument, parseDocument, serializeDocument, type ModuloDocument, type SavedDocument } from '../schema/document';
import type { DocumentSettings } from '../schema/settings';
import { Autosave, adoptDraft, findDrafts, type SaveState } from '../storage/autosave';
import { local } from '../storage/local';
import type { Store } from '../storage/store';

export interface SessionState {
  save: SaveState;
  /** False while another window has the document open. */
  writable: boolean;
  document: ModuloDocument;
}

/** The locks that make this window the one that edits a document. */
interface Hold {
  release: () => void;
  /** Called when nothing more will be saved from here. */
  doneSaving: () => void;
}

/** How long to wait for another window, which may be frozen, to save its last words. */
const WAIT_FOR_OTHER = 4000;
const BROUGHT_BACK = 'Text from your last visit that hadn’t been saved yet was brought back.';
/** From this many characters on, text that goes at once is kept as an earlier version. */
const MUCH = 300;
const KEPT_ASIDE = 'Some text from another window didn’t fit this document any more. You’ll find it under Earlier versions.';

/** One open document: its current contents, saving, and the promise that only one window edits it. */
export class DocumentSession {
  private state: SessionState = { save: { kind: 'saved' }, writable: false, document: emptyDocument() };
  private autosave: Autosave | null = null;
  private hold: Hold | null = null;
  private taking: Promise<ModuloDocument> | null = null;
  private closed = false;
  /** What the document held when it was opened, until something changes. */
  private opened: { saved: SavedDocument; at: number } | null = null;
  private keeping: Promise<void> = Promise.resolve();
  private readonly listeners = new Set<() => void>();
  /** What the person should know about how this document was opened. */
  notice: string | null = null;

  private constructor(readonly id: string, private readonly store: Store) {}

  static async open(store: Store, id: string): Promise<DocumentSession> {
    const session = new DocumentSession(id, store);
    // First the lock, then the contents, so that they can't change in between.
    const writable = await session.claim(false);
    try {
      if (writable) await session.start();
      else {
        const loaded = await session.load();
        const draft = findDrafts(local, id, loaded.revision).find(({ fits }) => fits);
        session.state = { ...session.state, document: (draft && readable(draft.saved)) ?? parseDocument(loaded.saved) };
      }
    } catch (error) {
      session.letGo();
      throw error;
    }
    return session;
  }

  private async load() {
    const loaded = await this.store.load(this.id);
    if (!loaded || loaded.removedAt !== null) throw new Error('This document doesn’t exist on this device.');
    return loaded;
  }

  /** Reserves the document for this window. With `force`, takes it from another one. */
  private async claim(force: boolean): Promise<boolean> {
    if (!('locks' in navigator)) return true;
    const hold: Hold = { release: () => {}, doneSaving: () => {} };
    const got = await new Promise<boolean>((resolve) => {
      navigator.locks
        .request(`modulo-document-${this.id}`, force ? { steal: true } : { ifAvailable: true }, (lock) => {
          if (lock) this.hold = hold;
          resolve(lock !== null);
          return lock && new Promise<void>((done) => (hold.release = done));
        })
        // Rejects when another window takes the document over.
        .catch(() => {
          resolve(false);
          if (this.hold === hold) void this.lost(hold);
        });
    });
    if (!got) return false;
    await new Promise<void>((resolve) => {
      const waiting = new AbortController();
      const timer = setTimeout(() => waiting.abort(), WAIT_FOR_OTHER);
      navigator.locks
        .request(`modulo-saving-${this.id}`, { signal: waiting.signal }, () => {
          clearTimeout(timer);
          resolve();
          return new Promise<void>((done) => (hold.doneSaving = done));
        })
        .catch(() => resolve());
    });
    return true;
  }

  private letGo(): void {
    this.hold?.release();
    this.hold?.doneSaving();
    this.hold = null;
  }

  private async lost(hold: Hold): Promise<void> {
    this.hold = null;
    if (!this.closed) {
      this.set({ writable: false });
      this.autosave?.leaving();
      await this.autosave?.flush();
      this.autosave?.stop();
    }
    hold.doneSaving();
  }

  /** Reads the document, together with text that was written down but not saved, and begins saving. */
  private async start(): Promise<void> {
    const loaded = await this.load();
    let document = parseDocument(loaded.saved);
    const adopted: string[] = [];
    this.notice = null;
    for (const draft of findDrafts(local, this.id, loaded.revision)) {
      if (JSON.stringify(draft.saved) === JSON.stringify(loaded.saved)) {
        local.removeItem(draft.key);
        continue;
      }
      const contents = readable(draft.saved);
      if (!contents) continue;
      if (draft.fits && !adopted.length) {
        document = contents;
        adoptDraft(local, draft, loaded.revision);
        adopted.push(draft.key);
        this.notice ??= BROUGHT_BACK;
      } else {
        // The document went on without this text. It must not replace anything, but it must not disappear either.
        try {
          await this.store.keepVersion(this.id, draft.saved, draft.at || undefined);
          local.removeItem(draft.key);
          this.notice = KEPT_ASIDE;
        } catch {
          // It stays where it is, for the next time.
        }
      }
    }
    this.autosave?.stop();
    this.autosave = new Autosave({
      id: this.id,
      revision: loaded.revision,
      drafts: local,
      adopted,
      save: (saved, revision) => this.store.save(this.id, saved, revision),
      onState: (save) => this.set({ save }),
    });
    this.opened = { saved: loaded.saved, at: loaded.updatedAt };
    this.set({ document, writable: true, save: { kind: 'saved' } });
    if (adopted.length) this.changed();
  }

  /** Moves editing to this window. Returns the newest contents, which the other window may have changed. */
  takeOver(): Promise<ModuloDocument> {
    this.taking ??= (async () => {
      if (!this.hold) await this.claim(true);
      await this.start();
      return this.state.document;
    })().finally(() => (this.taking = null));
    return this.taking;
  }

  getState = (): SessionState => this.state;
  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };
  private set(change: Partial<SessionState>): void {
    this.state = { ...this.state, ...change };
    for (const listener of this.listeners) listener();
  }

  /** Keeps a text as an earlier version, without making anyone wait for it. */
  private keep(saved: SavedDocument, at?: number): void {
    this.keeping = this.keeping.then(() => this.store.keepVersion(this.id, saved, at)).catch(() => {});
  }

  private changed(): void {
    if (this.opened) this.keep(this.opened.saved, this.opened.at);
    this.opened = null;
    this.autosave?.changed(() => serializeDocument(this.state.document));
  }

  setBody(body: Node): void {
    if (!this.state.writable) return;
    const lost = this.state.document.body.content.size - body.content.size;
    if (lost > MUCH && lost > body.content.size) this.keep(serializeDocument(this.state.document));
    this.set({ document: { ...this.state.document, body } });
    this.changed();
  }

  setSettings(settings: DocumentSettings): void {
    if (!this.state.writable) return;
    this.set({ document: { ...this.state.document, settings } });
    this.changed();
  }

  setBibliography(bibliography: string): void {
    if (!this.state.writable) return;
    this.set({ document: { ...this.state.document, bibliography } });
    this.changed();
  }

  /** Call when the page is hidden or closing. Returns false if there is text that isn't safe anywhere. */
  leaving = (): boolean => this.autosave?.leaving() ?? true;
  flush = async (): Promise<void> => this.autosave?.flush();

  /** Keeps the current text as an earlier version, before something replaces it. */
  async keepVersion(): Promise<void> {
    await this.store.keepVersion(this.id, serializeDocument(this.state.document));
  }

  /** Puts text that can't be saved here into a new document and returns its id. */
  async moveToNew(): Promise<string> {
    const { id } = await this.store.create(serializeDocument(this.state.document));
    this.autosave?.discard();
    return id;
  }

  async close(): Promise<void> {
    this.closed = true;
    this.leaving();
    await this.flush();
    await this.keeping;
    this.autosave?.stop();
    this.letGo();
    this.listeners.clear();
  }
}

function readable(saved: SavedDocument): ModuloDocument | null {
  try {
    return parseDocument(saved);
  } catch {
    return null;
  }
}
