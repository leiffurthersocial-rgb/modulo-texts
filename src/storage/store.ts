import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import { documentTitle, type SavedDocument } from '../schema/document';
import { schema } from '../schema/schema';
import { countWords } from '../schema/words';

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
    super('This document was changed in another window.');
  }
}

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
const VERSION_EVERY = 10 * MINUTE;
const KEEP_REMOVED = 30 * DAY;

/** Keeps every version of the last day, then the newest of each day for a month. */
export function versionsToDrop(versions: { key: number; at: number }[], now: number): number[] {
  const days = new Set<number>();
  return [...versions]
    .sort((a, b) => b.at - a.at)
    .filter(({ at }) => {
      const age = now - at;
      if (age <= DAY) return false;
      const day = Math.floor(age / DAY);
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
    private readonly db: IDBPDatabase<Database>,
    private readonly now: () => number,
  ) {}

  static async open(now: () => number = Date.now): Promise<Store> {
    const db = await openDB<Database>('modulo-texts', 1, {
      upgrade(db) {
        db.createObjectStore('info', { keyPath: 'id' });
        db.createObjectStore('contents', { keyPath: 'id' });
        db.createObjectStore('versions', { keyPath: 'key', autoIncrement: true }).createIndex('document', 'documentId');
        db.createObjectStore('assets', { keyPath: 'id' });
      },
      // Lets a newer version of the app, open in another window, upgrade the database.
      blocking: (_current, _blocked, event) => (event.target as IDBDatabase).close(),
    });
    return new Store(db, now);
  }

  close(): void {
    this.db.close();
  }

  async create(saved: SavedDocument): Promise<DocumentInfo> {
    const now = this.now();
    const info = { id: crypto.randomUUID(), ...summary(saved), createdAt: now, updatedAt: now, removedAt: null, revision: 1 };
    const tx = this.db.transaction(['info', 'contents'], 'readwrite', { durability: 'strict' });
    await Promise.all([tx.objectStore('info').add(info), tx.objectStore('contents').add({ id: info.id, saved }), tx.done]);
    return info;
  }

  async load(id: string): Promise<(DocumentInfo & { saved: SavedDocument }) | undefined> {
    const tx = this.db.transaction(['info', 'contents']);
    const [info, contents] = await Promise.all([tx.objectStore('info').get(id), tx.objectStore('contents').get(id)]);
    return info && contents && { ...info, saved: contents.saved };
  }

  /** Saves and returns the new revision. Everything happens in one transaction, so a crash leaves either the old or the new state. */
  async save(id: string, saved: SavedDocument, revision: number): Promise<number> {
    const now = this.now();
    const words = summary(saved);
    const tx = this.db.transaction(['info', 'contents', 'versions'], 'readwrite', { durability: 'strict' });
    const [infos, contents, versions] = [tx.objectStore('info'), tx.objectStore('contents'), tx.objectStore('versions')];
    // Whatever happens below, the transaction's own result must not surface as a second, unhandled error.
    const done = tx.done.catch((error: unknown) => error);
    try {
      const info = await infos.get(id);
      if (!info || info.revision !== revision) throw new ConflictError();
      const earlier = await versions.index('document').getAll(id);
      if (now - Math.max(-Infinity, ...earlier.map((v) => v.at)) >= VERSION_EVERY) {
        const before = await contents.get(id);
        if (before) await versions.add({ documentId: id, at: info.updatedAt, title: info.title, words: info.words, saved: before.saved });
        for (const key of versionsToDrop(earlier as Version[], now)) await versions.delete(key);
      }
      await contents.put({ id, saved });
      await infos.put({ ...info, ...words, updatedAt: now, revision: revision + 1 });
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
    return (await this.db.getAll('info')).filter((d) => d.removedAt === null).sort((a, b) => b.updatedAt - a.updatedAt);
  }

  async listRemoved(): Promise<DocumentInfo[]> {
    return (await this.db.getAll('info')).filter((d) => d.removedAt !== null).sort((a, b) => b.removedAt! - a.removedAt!);
  }

  remove = (id: string) => this.setRemoved(id, this.now());
  restore = (id: string) => this.setRemoved(id, null);

  private async setRemoved(id: string, removedAt: number | null): Promise<void> {
    const tx = this.db.transaction('info', 'readwrite');
    const info = await tx.store.get(id);
    if (info) await tx.store.put({ ...info, removedAt });
    await tx.done;
  }

  /** Newest first, without contents. */
  async versions(id: string): Promise<Omit<Version, 'saved'>[]> {
    const all = (await this.db.getAllFromIndex('versions', 'document', id)) as Version[];
    return all.sort((a, b) => b.at - a.at || b.key - a.key).map(({ saved: _saved, ...version }) => version);
  }

  async loadVersion(key: number): Promise<Version | undefined> {
    return (await this.db.get('versions', key)) as Version | undefined;
  }

  async addAsset(asset: StoredAsset): Promise<void> {
    await this.db.put('assets', { ...asset, addedAt: this.now() });
  }

  async assets(ids: Iterable<string>): Promise<Map<string, StoredAsset>> {
    const tx = this.db.transaction('assets');
    const found = await Promise.all([...new Set(ids)].map((id) => tx.store.get(id)));
    return new Map(found.filter((asset) => asset !== undefined).map((asset) => [asset.id, asset]));
  }

  /** Removes what nobody can reach any more: documents 30 days in the bin, and images no document or version uses. */
  async cleanUp(): Promise<void> {
    const now = this.now();
    const tx = this.db.transaction(['info', 'contents', 'versions', 'assets'], 'readwrite');
    for (const { id, removedAt } of await tx.objectStore('info').getAll()) {
      if (removedAt === null || now - removedAt <= KEEP_REMOVED) continue;
      await tx.objectStore('info').delete(id);
      await tx.objectStore('contents').delete(id);
      for (const key of await tx.objectStore('versions').index('document').getAllKeys(id)) await tx.objectStore('versions').delete(key);
    }
    const used = new Set<string>();
    for (const { saved } of await tx.objectStore('contents').getAll()) assetIds(saved.body, used);
    for (const { saved } of await tx.objectStore('versions').getAll()) assetIds(saved.body, used);
    for (const { id, addedAt } of await tx.objectStore('assets').getAll()) {
      // A new image may belong to a change that isn't saved yet, or that undo could bring back.
      if (!used.has(id) && now - addedAt > DAY) await tx.objectStore('assets').delete(id);
    }
    await tx.done;
  }
}
