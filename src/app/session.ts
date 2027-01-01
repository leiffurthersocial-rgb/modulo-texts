import type { Node } from 'prosemirror-model';
import { parseDocument, serializeDocument, type ModuloDocument } from '../schema/document';
import type { DocumentSettings } from '../schema/settings';
import { Autosave, recoverDraft, type SaveState } from '../storage/autosave';
import type { Store } from '../storage/store';

export interface SessionState {
  save: SaveState;
  /** False while another window has the document open. */
  writable: boolean;
  document: ModuloDocument;
}

/** One open document: its current contents, saving, and the promise that only one window edits it. */
export class DocumentSession {
  private state: SessionState;
  private autosave: Autosave | null = null;
  private release: (() => void) | null = null;
  private closed = false;
  private readonly listeners = new Set<() => void>();

  private constructor(readonly id: string, private readonly store: Store, document: ModuloDocument, private revision: number, readonly recovered: boolean) {
    this.state = { save: { kind: 'saved' }, writable: false, document };
  }

  static async open(store: Store, id: string): Promise<DocumentSession> {
    const loaded = await store.load(id);
    if (!loaded || loaded.removedAt !== null) throw new Error('This document doesn’t exist on this device.');
    const draft = recoverDraft(localStorage, id, loaded.revision);
    let document = parseDocument(loaded.saved);
    let recovered = false;
    if (draft) {
      try {
        document = parseDocument(draft);
        recovered = true;
      } catch {
        // The draft is damaged. The saved document is still good.
      }
    }
    const session = new DocumentSession(id, store, document, loaded.revision, recovered);
    if (await session.claim(false)) {
      session.startSaving();
      if (recovered) session.changed();
    }
    return session;
  }

  /** Reserves the document for this window. With `force`, takes it from another one. */
  private claim(force: boolean): Promise<boolean> {
    if (!('locks' in navigator)) return Promise.resolve(true);
    return new Promise((resolve) => {
      navigator.locks
        .request(`modulo-document-${this.id}`, force ? { steal: true } : { ifAvailable: true }, (lock) => {
          resolve(lock !== null);
          return lock && new Promise<void>((done) => (this.release = done));
        })
        // Rejects when another window takes the document over.
        .catch(() => this.lost());
    });
  }

  private lost(): void {
    if (this.closed) return;
    this.release = null;
    void this.autosave?.flush();
    this.autosave?.stop();
    this.autosave = null;
    this.set({ writable: false });
  }

  private startSaving(): void {
    this.autosave = new Autosave({
      id: this.id,
      revision: this.revision,
      drafts: localStorage,
      save: (saved, revision) => this.store.save(this.id, saved, revision),
      onState: (save) => this.set({ save }),
    });
    this.set({ writable: true, save: { kind: 'saved' } });
  }

  /** Moves editing to this window. Returns the newest contents, which the other window may have changed. */
  async takeOver(): Promise<ModuloDocument> {
    await this.claim(true);
    // The other window saves its last words when it loses the document.
    await new Promise((done) => setTimeout(done, 400));
    const loaded = await this.store.load(this.id);
    if (!loaded) throw new Error('This document doesn’t exist any more.');
    this.revision = loaded.revision;
    const document = parseDocument(loaded.saved);
    this.set({ document });
    this.startSaving();
    return document;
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

  private changed(): void {
    this.autosave?.changed(() => serializeDocument(this.state.document));
  }

  setBody(body: Node): void {
    this.set({ document: { ...this.state.document, body } });
    this.changed();
  }

  setSettings(settings: DocumentSettings): void {
    this.set({ document: { ...this.state.document, settings } });
    this.changed();
  }

  setBibliography(bibliography: string): void {
    this.set({ document: { ...this.state.document, bibliography } });
    this.changed();
  }

  leaving = (): void => this.autosave?.leaving();
  flush = async (): Promise<void> => this.autosave?.flush();

  async close(): Promise<void> {
    this.closed = true;
    this.leaving();
    await this.flush();
    this.autosave?.stop();
    this.release?.();
    this.listeners.clear();
  }
}
