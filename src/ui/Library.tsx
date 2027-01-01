import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { updates } from '../app/offline';
import { emptyDocument, serializeDocument } from '../schema/document';
import { sampleBody } from '../schema/sample';
import { preferences } from '../app/preferences';
import { DEFAULT_SETTINGS, FORMATS, type Format } from '../schema/settings';
import { importImage } from '../app/images';
import { openFile, type OpenedFile } from '../import/open';
import type { DocumentInfo, Store } from '../storage/store';
import { PageSample } from './controls';
import { Settings } from './panels/Settings';

export interface OpenOptions {
  isNew?: boolean;
  /** Something to say about the document when it opens. */
  notice?: string | null;
  /** What its file had that deserves a look. */
  notes?: string[];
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

export function Library({ store, notice, onOpen }: Props) {
  const [documents, setDocuments] = useState<DocumentInfo[] | null>(null);
  const [removed, setRemoved] = useState<DocumentInfo[]>([]);
  const [message, setMessage] = useState(notice);
  const [undo, setUndo] = useState<DocumentInfo | null>(null);
  const update = useSyncExternalStore(updates.subscribe, updates.get);
  const picker = useRef<HTMLInputElement>(null);
  const [panel, setPanel] = useState<'writing' | 'tutorials' | null>(null);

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

  const create = (format: Format) => attempt(async () => {
    const settings = { ...DEFAULT_SETTINGS, ...preferences.get().usual, ...FORMATS[format].settings };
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
    let last: { id: string; notes: string[] } | null = null;
    for (const file of files) {
      try {
        const opened = await openFile(new Uint8Array(await file.arrayBuffer()), importImage);
        const id = await add(opened);
        if (opened.damaged) setMessage(`${file.name} is damaged. It was added to your documents, but words or pictures in it may be wrong. Use another copy if you have one.`);
        else last = { id, notes: opened.notes };
      } catch (error) {
        setMessage(`${file.name}: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
    if (last && files.length === 1) onOpen(last.id, { notes: last.notes });
    else await refresh();
  };
  const duplicate = (info: DocumentInfo) => attempt(async () => {
    const original = await store.load(info.id);
    if (!original) throw new Error('This document is no longer stored.');
    onOpen((await store.create(original.saved)).id, { notice: 'This is a copy. Change its title, so that you can tell them apart.' });
  });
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
        <div className="library-help">
          <button type="button" className="quiet" onClick={() => setPanel('tutorials')}>Tutorials</button>
          <button type="button" className="quiet" onClick={() => setPanel('writing')}>Settings</button>
        </div>
      </header>

      <section className="library-new" aria-label="New document">
        <div className="library-formats">
          {(Object.keys(FORMATS) as Format[]).map((format) => (
            <button key={format} type="button" aria-label={`New ${FORMATS[format].name.toLowerCase()}`} title={FORMATS[format].about} onClick={create(format)}>
              <PageSample format={format} />
              <b>{FORMATS[format].name}</b>
              <small>{FORMATS[format].about}</small>
            </button>
          ))}
        </div>
        <p className="library-open">
          You can change the format at any time. Already have a text? <button type="button" className="quiet" onClick={() => picker.current?.click()}>Open a file</button>
          {/* No file type filter: iPadOS greys out files whose type it doesn't know. */}
          <input ref={picker} type="file" multiple hidden aria-label="Choose a document" onChange={(event) => {
            const files = [...(event.target.files ?? [])];
            event.target.value = '';
            void openFiles(files);
          }} />
        </p>
      </section>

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
          <h2>You write, the page takes care of itself</h2>
          <ul>
            <li><b>Typeset, not just formatted.</b> The PDF has the spacing, word division and formulas of a printed journal.</li>
            <li><b>Numbers that stay right.</b> Move a figure or an equation, and every mention of it follows.</li>
            <li><b>Formulas as fast as text.</b> Type <code>$x^2$</code> and keep going.</li>
            <li><b>Sources by DOI.</b> Paste the number. The citation and the list of sources are made for you.</li>
            <li><b>One text, five formats.</b> Turn a manuscript with line numbers into a two-column article with one tap.</li>
            <li><b>A last look before you hand it in.</b> Lost references, doubled words and forgotten notes are found for you.</li>
          </ul>
          <p>Your documents are kept on this device and nowhere else. They will be listed here.</p>
          <p><button type="button" onClick={openExample}>Open an example document</button></p>
        </section>
      )}
      <ul className="documents">
        {documents?.map((info) => (
          <li key={info.id}>
            <a href={`#/document/${info.id}`}>
              <span className="document-title">{info.title || 'Untitled'}</span>
              <span className="document-facts">{info.words.toLocaleString('en')} words, changed {when(info.updatedAt)}</span>
            </a>
            <button type="button" className="quiet" aria-label={`Duplicate ${info.title || 'Untitled'}`} onClick={duplicate(info)}>Duplicate</button>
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
      {panel && <Settings key={panel} start={panel} onClose={() => setPanel(null)} />}
    </main>
  );
}
