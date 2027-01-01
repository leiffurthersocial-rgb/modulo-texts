import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import { documentTitle, type SavedDocument } from '../schema/document';
import { schema } from '../schema/schema';
import { countWords } from '../schema/words';
import { t } from '../i18n';

export interface DocumentInfo {
  id: string;
  title: string;
  words: number;
  createdAt: number;
  updatedAt: number;
  removedAt: number | null;
  /** Goes up by one with every save. */
  revision: number;
}

export interface StoredAsset {
  /** Made from the contents, so the same image is only kept once. */
  id: string;
  bytes: Uint8Array;
  type: string;
  width: number;
  height: number;
}

export interface Version {
  key: number;
  documentId: string;
  at: number;
  title: string;
  words: number;
  saved: SavedDocument;
}

interface Database extends DBSchema {
  info: { key: string; value: DocumentInfo };
  contents: { key: string; value: { id: string; saved: SavedDocument } };
  versions: { key: number; value: Omit<Version, 'key'> & { key?: number }; indexes: { document: string } };
  assets: { key: string; value: StoredAsset & { addedAt: number } };
}

/** Another window has saved this document since it was opened here. */
export class ConflictError extends Error {
  constructor() {
    super(t('This document was changed in another window.'));
  }
}

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
const VERSION_EVERY = 10 * MINUTE;
const KEEP_REMOVED = 30 * DAY;
/** Never thinned out, whatever the clock says. */
const KEEP_NEWEST = 3;

/** Keeps every version of the last day, then the newest of each day for a month. */
export function versionsToDrop(versions: { key: number; at: number }[], now: number): number[] {
  const days = new Set<number>();
  return [...versions]
    .sort((a, b) => b.at - a.at)
    .filter(({ at }, i) => {
      const age = now - at;
      if (age <= DAY) return false;
      const day = Math.floor(age / DAY);
      if (i < KEEP_NEWEST) {
        days.add(day);
        return false;
      }
      if (day > 30 || days.has(day)) return true;
      days.add(day);
      return false;
    })
    .map(({ key }) => key);
}

function summary(saved: SavedDocument): { title: string; words: number } {
  const body = schema.nodeFromJSON(saved.body);
  return { title: documentTitle(body), words: countWords(body) };
}

function assetIds(value: unknown, found: Set<string>): void {
  if (Array.isArray(value)) for (const item of value) assetIds(item, found);
  else if (typeof value === 'object' && value !== null) {
    for (const [key, item] of Object.entries(value)) {
      if (key === 'asset' && typeof item === 'string') found.add(item);
      else assetIds(item, found);
    }
  }
}

/** All documents on this device, in the browser's database. */
export class Store {
  private constructor(
    private db: IDBPDatabase<Database> | null,
    private readonly now: () => number,
  ) {}

  static async open(now: () => number = Date.now): Promise<Store> {
    const store = new Store(null, now);
    await store.connect();
    return store;
  }

  private async connect(): Promise<IDBPDatabase<Database>> {
    this.db ??= await openDB<Database>('modulo-texts', 1, {
      upgrade(db) {
        db.createObjectStore('info', { keyPath: 'id' });
        db.createObjectStore('contents', { keyPath: 'id' });
        db.createObjectStore('versions', { keyPath: 'key', autoIncrement: true }).createIndex('document', 'documentId');
        db.createObjectStore('assets', { keyPath: 'id' });
      },
      // Lets a newer version of the app, open in another window, upgrade the database.
      blocking: () => this.close(),
      terminated: () => (this.db = null),
    });
    return this.db;
  }

  /** Runs some work on the database. Browsers sometimes close it, for example in the background. Then it is opened again. */
  private async use<T>(work: (db: IDBPDatabase<Database>) => Promise<T>): Promise<T> {
    const db = await this.connect();
    try {
      return await work(db);
    } catch (error) {
      if (!(error instanceof DOMException) || error.name !== 'InvalidStateError') throw error;
      if (this.db === db) this.close();
      return work(await this.connect());
    }
  }

  close(): void {
    this.db?.close();
    this.db = null;
  }

  async create(saved: SavedDocument): Promise<DocumentInfo> {
    const now = this.now();
    const info = { id: crypto.randomUUID(), ...summary(saved), createdAt: now, updatedAt: now, removedAt: null, revision: 1 };
    return this.use(async (db) => {
      const tx = db.transaction(['info', 'contents'], 'readwrite', { durability: 'strict' });
      await Promise.all([tx.objectStore('info').add(info), tx.objectStore('contents').add({ id: info.id, saved }), tx.done]);
      return info;
    });
  }

  async load(id: string): Promise<(DocumentInfo & { saved: SavedDocument }) | undefined> {
    return this.use(async (db) => {
      const tx = db.transaction(['info', 'contents']);
      const [info, contents] = await Promise.all([tx.objectStore('info').get(id), tx.objectStore('contents').get(id)]);
      return info && contents && { ...info, saved: contents.saved };
    });
  }

  /** Saves and returns the new revision. Everything happens in one transaction, so a crash leaves either the old or the new state. */
  save(id: string, saved: SavedDocument, revision: number): Promise<number> {
    return this.use((db) => this.saveIn(db, id, saved, revision));
  }

  private async saveIn(db: IDBPDatabase<Database>, id: string, saved: SavedDocument, revision: number): Promise<number> {
    const now = this.now();
    const words = summary(saved);
    const tx = db.transaction(['info', 'contents', 'versions'], 'readwrite', { durability: 'strict' });
    const [infos, contents, versions] = [tx.objectStore('info'), tx.objectStore('contents'), tx.objectStore('versions')];
    // Whatever happens below, the transaction's own result must not surface as a second, unhandled error.
    const done = tx.done.catch((error: unknown) => error);
    try {
      const info = await infos.get(id);
      if (!info || info.revision !== revision) throw new ConflictError();
      const earlier = await versions.index('document').getAll(id);
      // Times in the future come from a clock that was wrong for a while.
      if (now - Math.max(-Infinity, ...earlier.map((v) => v.at).filter((at) => at <= now)) >= VERSION_EVERY) {
        const before = await contents.get(id);
        // It may have been kept already, when the document was opened.
        if (before && !earlier.some(({ at }) => at === info.updatedAt)) await versions.add({ documentId: id, at: info.updatedAt, title: info.title, words: info.words, saved: before.saved });
        for (const key of versionsToDrop(earlier as Version[], now)) await versions.delete(key);
      }
      await contents.put({ id, saved });
      // Writing in a document that was deleted in another window brings it back.
      await infos.put({ ...info, ...words, updatedAt: now, removedAt: null, revision: revision + 1 });
    } catch (error) {
      try { tx.abort(); } catch { /* already over */ }
      await done;
      throw error;
    }
    const failure = await done;
    if (failure) throw failure;
    return revision + 1;
  }

  async list(): Promise<DocumentInfo[]> {
    return (await this.use((db) => db.getAll('info'))).filter((d) => d.removedAt === null).sort((a, b) => b.updatedAt - a.updatedAt);
  }

  async listRemoved(): Promise<DocumentInfo[]> {
    return (await this.use((db) => db.getAll('info'))).filter((d) => d.removedAt !== null).sort((a, b) => b.removedAt! - a.removedAt!);
  }

  remove = (id: string) => this.setRemoved(id, this.now());
  restore = (id: string) => this.setRemoved(id, null);

  private async setRemoved(id: string, removedAt: number | null): Promise<void> {
    await this.use(async (db) => {
      const tx = db.transaction('info', 'readwrite');
      const info = await tx.store.get(id);
      if (info) await tx.store.put({ ...info, removedAt });
      await tx.done;
    });
  }

  /** Newest first, without contents. */
  async versions(id: string): Promise<Omit<Version, 'saved'>[]> {
    const all = (await this.use((db) => db.getAllFromIndex('versions', 'document', id))) as Version[];
    return all.sort((a, b) => b.at - a.at || b.key - a.key).map(({ saved: _saved, ...version }) => version);
  }

  async loadVersion(key: number): Promise<Version | undefined> {
    return (await this.use((db) => db.get('versions', key))) as Version | undefined;
  }

  /** Keeps a text as an earlier version right now, unless the newest version is the same. */
  async keepVersion(id: string, saved: SavedDocument, at = this.now()): Promise<void> {
    const words = summary(saved);
    await this.use(async (db) => {
      const tx = db.transaction('versions', 'readwrite', { durability: 'strict' });
      const newest = ((await tx.store.index('document').getAll(id)) as Version[]).sort((a, b) => a.key - b.key).at(-1);
      if (!newest || JSON.stringify(newest.saved) !== JSON.stringify(saved)) await tx.store.add({ documentId: id, at, ...words, saved });
      await tx.done;
    });
  }

  /** An image that is already stored keeps its bytes, because other documents may use it. */
  async addAsset(asset: StoredAsset): Promise<void> {
    await this.use(async (db) => {
      const tx = db.transaction('assets', 'readwrite');
      const stored = await tx.store.get(asset.id);
      await tx.store.put({ ...(stored ?? asset), addedAt: this.now() });
      await tx.done;
    });
  }

  async assets(ids: Iterable<string>): Promise<Map<string, StoredAsset>> {
    const wanted = [...new Set(ids)];
    const found = await this.use((db) => {
      const tx = db.transaction('assets');
      return Promise.all(wanted.map((id) => tx.store.get(id)));
    });
    return new Map(found.filter((asset) => asset !== undefined).map((asset) => [asset.id, asset]));
  }

  /**
   * Removes what nobody can reach any more: documents 30 days in the bin, and images no document, version or
   * draft uses. While a document is `open` somewhere, undo could still bring an image back, so none is removed.
   */
  async cleanUp({ drafts = [], open = false }: { drafts?: unknown[]; open?: boolean } = {}): Promise<void> {
    const now = this.now();
    const used = new Set<string>();
    assetIds(drafts, used);
    await this.use(async (db) => {
      const tx = db.transaction(['info', 'contents', 'versions', 'assets'], 'readwrite');
      for (const { id, removedAt } of await tx.objectStore('info').getAll()) {
        if (removedAt === null || now - removedAt <= KEEP_REMOVED) continue;
        await tx.objectStore('info').delete(id);
        await tx.objectStore('contents').delete(id);
        for (const key of await tx.objectStore('versions').index('document').getAllKeys(id)) await tx.objectStore('versions').delete(key);
      }
      if (!open) {
        for (const { saved } of await tx.objectStore('contents').getAll()) assetIds(saved.body, used);
        for (const { saved } of await tx.objectStore('versions').getAll()) assetIds(saved.body, used);
        for (const { id, addedAt } of await tx.objectStore('assets').getAll()) {
          // A new image may belong to a change that isn't saved yet.
          if (!used.has(id) && now - addedAt > DAY) await tx.objectStore('assets').delete(id);
        }
      }
      await tx.done;
    });
  }
}
