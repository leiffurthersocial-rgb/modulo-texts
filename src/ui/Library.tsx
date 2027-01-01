import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { updates } from '../app/offline';
import { emptyDocument, serializeDocument } from '../schema/document';
import { sampleBody } from '../schema/sample';
import { DEFAULT_SETTINGS, TEMPLATE_SETTINGS, type DocumentSettings } from '../schema/settings';
import { importImage } from '../app/images';
import { openFile, type OpenedFile } from '../import/open';
import type { DocumentInfo, Store } from '../storage/store';

export interface OpenOptions {
  isNew?: boolean;
  /** Something to say about the document when it opens. */
  notice?: string | null;
}

interface Props {
  store: Store;
  notice: string | null;
  onOpen: (id: string, options?: OpenOptions) => void;
}

const isInstalled = () => matchMedia('(display-mode: standalone)').matches || ('standalone' in navigator && navigator.standalone === true);
const isSafari = () => /Safari\//.test(navigator.userAgent) && !/Chrome|Chromium|CriOS|FxiOS|Edg/.test(navigator.userAgent);

function when(time: number): string {
  const date = new Date(time);
  const today = new Date();
  if (date.toDateString() === today.toDateString()) return `today at ${date.toLocaleTimeString(undefined, { timeStyle: 'short' })}`;
  return date.toLocaleDateString(undefined, { day: 'numeric', month: 'long', ...(date.getFullYear() === today.getFullYear() ? {} : { year: 'numeric' }) });
}

/** What a reader noticed, as one message. */
function toCheck(notes: string[]): string | null {
  if (!notes.length) return null;
  const more = notes.length - 4;
  return `Worth checking in this document. ${notes.slice(0, 4).map((note) => (/[.!?]$/.test(note) ? note : `${note}.`)).join(' ')}${more > 0 ? ` And ${more} more.` : ''}`;
}

export function Library({ store, notice, onOpen }: Props) {
  const [documents, setDocuments] = useState<DocumentInfo[] | null>(null);
  const [removed, setRemoved] = useState<DocumentInfo[]>([]);
  const [message, setMessage] = useState(notice);
  const [undo, setUndo] = useState<DocumentInfo | null>(null);
  const update = useSyncExternalStore(updates.subscribe, updates.get);
  const picker = useRef<HTMLInputElement>(null);

  const refresh = useCallback(async () => {
    setDocuments(await store.list());
    setRemoved(await store.listRemoved());
  }, [store]);
  useEffect(() => {
    document.title = 'Modulo Texts';
    refresh().catch((error: unknown) => setMessage(`Your documents can’t be read: ${String(error)}`));
    const again = () => document.visibilityState === 'visible' && void refresh();
    document.addEventListener('visibilitychange', again);
    return () => document.removeEventListener('visibilitychange', again);
  }, [refresh]);

  const attempt = (work: () => Promise<void>) => () =>
    void work().catch((error: unknown) => setMessage(error instanceof Error ? error.message : String(error)));

  const create = (template: DocumentSettings['template']) => attempt(async () => {
    const settings = { ...DEFAULT_SETTINGS, template, ...TEMPLATE_SETTINGS[template] };
    const info = await store.create(serializeDocument(emptyDocument(settings)));
    void navigator.storage?.persist?.();
    onOpen(info.id, { isNew: true });
  });
  const openExample = attempt(async () => {
    const info = await store.create(serializeDocument({ body: sampleBody(), settings: DEFAULT_SETTINGS, bibliography: '' }));
    onOpen(info.id);
  });
  const add = async ({ saved, assets }: OpenedFile): Promise<string> => {
    for (const asset of assets) await store.addAsset(asset);
    return (await store.create(saved)).id;
  };
  const openFiles = async (files: File[]) => {
    let last: { id: string; notice: string | null } | null = null;
    for (const file of files) {
      try {
        const opened = await openFile(new Uint8Array(await file.arrayBuffer()), importImage);
        const id = await add(opened);
        if (opened.damaged) setMessage(`${file.name} is damaged. It was added to your documents, but words or pictures in it may be wrong. Use another copy if you have one.`);
        else last = { id, notice: toCheck(opened.notes) };
      } catch (error) {
        setMessage(`${file.name}: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
    if (last && files.length === 1) onOpen(last.id, { notice: last.notice });
    else await refresh();
  };
  const remove = (info: DocumentInfo) => attempt(async () => {
    await store.remove(info.id);
    setUndo(info);
    await refresh();
  });
  const restore = (info: DocumentInfo) => attempt(async () => {
    await store.restore(info.id);
    setUndo(null);
    await refresh();
  });

  return (
    <main className="library" onDragOver={(event) => event.preventDefault()} onDrop={(event) => {
      event.preventDefault();
      void openFiles([...event.dataTransfer.files]);
    }}>
      <header>
        <h1>Modulo Texts</h1>
        <div className="library-new">
          <button type="button" className="primary" onClick={create('paper')}>New paper</button>
          <button type="button" onClick={create('report')}>New report</button>
          <button type="button" onClick={() => picker.current?.click()}>Open a file</button>
          {/* No file type filter: iPadOS greys out files whose type it doesn't know. */}
          <input ref={picker} type="file" multiple hidden aria-label="Choose a document" onChange={(event) => {
            const files = [...(event.target.files ?? [])];
            event.target.value = '';
            void openFiles(files);
          }} />
        </div>
      </header>

      {update && (
        <p className="notice" role="status">
          A new version of Modulo Texts is ready. <button type="button" className="quiet" onClick={attempt(async () => {
            const { held } = await navigator.locks.query();
            if (held?.some(({ name }) => name?.startsWith('modulo-document-'))) throw new Error('Close the other windows of Modulo Texts first. The update reloads all of them.');
            update();
          })}>Update now</button>
        </p>
      )}
      {message && <p className="notice is-error" role="alert">{message}</p>}
      {undo && (
        <p className="notice" role="status">
          “{undo.title || 'Untitled'}” was deleted. <button type="button" className="quiet" autoFocus onClick={restore(undo)}>Undo</button>
        </p>
      )}

      {documents?.length === 0 && (
        <section className="library-empty">
          <p>Your documents will be listed here. They are kept on this device and nowhere else.</p>
          <button type="button" className="quiet" onClick={openExample}>Open an example document</button>
        </section>
      )}
      <ul className="documents">
        {documents?.map((info) => (
          <li key={info.id}>
            <a href={`#/document/${info.id}`}>
              <span className="document-title">{info.title || 'Untitled'}</span>
              <span className="document-facts">{info.words.toLocaleString('en')} words, changed {when(info.updatedAt)}</span>
            </a>
            <button type="button" className="quiet" aria-label={`Delete ${info.title || 'Untitled'}`} onClick={remove(info)}>Delete</button>
          </li>
        ))}
      </ul>

      {removed.length > 0 && (
        <details className="removed">
          <summary>Recently deleted ({removed.length})</summary>
          <p className="hint">Kept for 30 days.</p>
          <ul className="documents">
            {removed.map((info) => (
              <li key={info.id}>
                <span className="document-title">{info.title || 'Untitled'}</span>
                <button type="button" className="quiet" aria-label={`Restore ${info.title || 'Untitled'}`} onClick={restore(info)}>Restore</button>
              </li>
            ))}
          </ul>
        </details>
      )}

      {isSafari() && !isInstalled() && (
        <aside className="install">
          <p>
            <strong>Safari may delete your documents</strong> if you don’t visit for a week. Add this page to your Home Screen or Dock to prevent that.
            The installed app starts with its own empty library, so save documents as files first and open them there.
          </p>
        </aside>
      )}
    </main>
  );
}
