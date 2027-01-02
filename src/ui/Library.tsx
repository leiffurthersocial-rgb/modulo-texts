import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { installation } from '../app/install';
import { updates } from '../app/offline';
import { fold, searchWords } from '../app/search';
import { emptyDocument, serializeDocument } from '../schema/document';
import { asCopy } from '../app/copy';
import { sampleBody } from '../schema/sample';
import { preferences } from '../app/preferences';
import { closestLanguage, DEFAULT_SETTINGS, FORMATS, type Format } from '../schema/settings';
import { importImage } from '../app/images';
import { openFile, type OpenedFile } from '../import/open';
import type { DocumentInfo, Store } from '../storage/store';
import { Rich } from './Rich';
import { PageSample } from './controls';
import { Settings } from './panels/Settings';
import { counted, formatDate, t } from '../i18n';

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
  if (date.toDateString() === today.toDateString()) return t('today at {time}', { time: formatDate(date, { timeStyle: 'short' }) });
  return t('on {date}', { date: formatDate(date, { day: 'numeric', month: 'long', ...(date.getFullYear() === today.getFullYear() ? {} : { year: 'numeric' }) }) });
}

export function Library({ store, notice, onOpen }: Props) {
  const [documents, setDocuments] = useState<DocumentInfo[] | null>(null);
  const [removed, setRemoved] = useState<DocumentInfo[]>([]);
  const [message, setMessage] = useState(notice);
  const [undo, setUndo] = useState<DocumentInfo | null>(null);
  const update = useSyncExternalStore(updates.subscribe, updates.get);
  const canInstall = useSyncExternalStore(installation.subscribe, installation.isOffered);
  const [query, setQuery] = useState('');
  const picker = useRef<HTMLInputElement>(null);
  const [panel, setPanel] = useState<'writing' | 'tutorials' | null>(null);

  const refresh = useCallback(async () => {
    setDocuments(await store.list());
    setRemoved(await store.listRemoved());
  }, [store]);
  useEffect(() => {
    document.title = 'Modulo Texts';
    refresh().catch((error: unknown) => setMessage(t('Your documents can’t be read: {reason}', { reason: String(error) })));
    const again = () => document.visibilityState === 'visible' && void refresh();
    document.addEventListener('visibilitychange', again);
    return () => document.removeEventListener('visibilitychange', again);
  }, [refresh]);

  const attempt = (work: () => Promise<void>) => () =>
    void work().catch((error: unknown) => setMessage(error instanceof Error ? error.message : String(error)));

  const create = (format: Format) => attempt(async () => {
    const settings = { ...DEFAULT_SETTINGS, language: closestLanguage(preferences.get().appLanguage)!, ...preferences.get().usual, ...FORMATS[format].settings };
    const info = await store.create(serializeDocument(emptyDocument(settings)));
    void navigator.storage?.persist?.();
    onOpen(info.id, { isNew: true });
  });
  const openExample = attempt(async () => {
    const sampleLanguage = closestLanguage(preferences.get().appLanguage)!;
    const info = await store.create(serializeDocument({ body: sampleBody(sampleLanguage), settings: { ...DEFAULT_SETTINGS, language: sampleLanguage }, bibliography: '' }));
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
        if (opened.damaged) setMessage(t('{name} is damaged. It was added to your documents, but words or pictures in it may be wrong. Use another copy if you have one.', { name: file.name }));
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
    if (!original) throw new Error(t('This document is no longer stored.'));
    onOpen((await store.create(asCopy(original.saved, t('copy')))).id, { notice: t('This is a copy. The original stays as it was.') });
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

  // The five large pages introduce the app. Later the own texts matter more.
  const isStart = !documents?.length;
  const wanted = searchWords(query);
  const shown = documents?.filter(({ title }) => wanted.every((word) => fold(title || t('Untitled')).includes(word)));
  const openButton = <button type="button" className="quiet" onClick={() => picker.current?.click()}>{t('Open a file')}</button>;

  return (
    <main className="library" onDragOver={(event) => event.preventDefault()} onDrop={(event) => {
      event.preventDefault();
      void openFiles([...event.dataTransfer.files]);
    }}>
      <header>
        <h1>Modulo Texts</h1>
        <div className="library-help">
          <button type="button" className="quiet" onClick={() => setPanel('tutorials')}>{t('Tutorials')}</button>
          <button type="button" className="quiet" onClick={() => setPanel('writing')}>{t('Settings')}</button>
        </div>
      </header>

      <section className={`library-new ${isStart ? '' : 'is-short'}`} aria-label={t('New document')}>
        {!isStart && <h2>{t('New document')}</h2>}
        <div className="library-formats">
          {(Object.keys(FORMATS) as Format[]).map((format) => (
            <button key={format} type="button" aria-label={t(`New ${FORMATS[format].name.toLowerCase()}`)} title={t(FORMATS[format].about)} onClick={create(format)}>
              <PageSample format={format} />
              <b>{t(FORMATS[format].name)}</b>
              {isStart && <small>{t(FORMATS[format].about)}</small>}
            </button>
          ))}
        </div>
        {isStart && <p className="library-open">{t('You can change the format at any time. Already have a text?')} {openButton}</p>}
        {/* No file type filter: iPadOS greys out files whose type it doesn't know. */}
        <input ref={picker} type="file" multiple hidden aria-label={t('Choose a document')} onChange={(event) => {
          const files = [...(event.target.files ?? [])];
          event.target.value = '';
          void openFiles(files);
        }} />
      </section>

      {update && (
        <p className="notice" role="status">
          {t('A new version of Modulo Texts is ready.')} <button type="button" className="quiet" onClick={attempt(async () => {
            const { held } = await navigator.locks.query();
            if (held?.some(({ name }) => name?.startsWith('modulo-document-'))) throw new Error(t('Close the other windows of Modulo Texts first. The update reloads all of them.'));
            update();
          })}>{t('Update now')}</button>
        </p>
      )}
      {message && <p className="notice is-error" role="alert">{message}</p>}
      {undo && (
        <p className="notice" role="status">
          {t('“{title}” was deleted.', { title: undo.title || t('Untitled') })} <button type="button" className="quiet" autoFocus onClick={restore(undo)}>{t('Undo')}</button>
        </p>
      )}

      {documents?.length === 0 && (
        <section className="library-empty">
          <h2>{t('You write, the page takes care of itself')}</h2>
          <ul>
            <li><Rich text={t('**Typeset, not just formatted.** The PDF has the spacing, word division and formulas of a printed journal.')} /></li>
            <li><Rich text={t('**Numbers that stay right.** Move a figure or an equation, and every mention of it follows.')} /></li>
            <li><Rich text={t('**Formulas as fast as text.** Type `$x^2$` and keep going.')} /></li>
            <li><Rich text={t('**Sources by DOI.** Paste the number. The citation and the list of sources are made for you.')} /></li>
            <li><Rich text={t('**One text, five formats.** Turn a manuscript with line numbers into a two-column article with one tap.')} /></li>
            <li><Rich text={t('**A last look before you hand it in.** Lost references, doubled words and forgotten notes are found for you.')} /></li>
          </ul>
          <p>{t('Your documents are kept on this device and nowhere else. They will be listed here.')}</p>
          <p><button type="button" onClick={openExample}>{t('Open an example document')}</button></p>
        </section>
      )}
      {!isStart && (
        <div className="library-own">
          <h2>{t('Your documents')}</h2>
          {(documents.length > 7 || query) && <input type="search" aria-label={t('Search your documents')} placeholder={t('Search your documents')} value={query} autoComplete="off" autoCorrect="off" spellCheck={false} onChange={(event) => setQuery(event.target.value)} />}
          <span>
            {openButton}
            <button type="button" className="quiet" onClick={openExample}>{t('Open an example document')}</button>
          </span>
        </div>
      )}
      {!isStart && shown?.length === 0 && <p className="hint">{t('No document has this in its title.')}</p>}
      <ul className="documents">
        {shown?.map((info) => (
          <li key={info.id}>
            <a href={`#/document/${info.id}`}>
              <span className="document-title">{info.title || t('Untitled')}</span>
              <span className="document-facts">{counted(info.words, '{n} word, changed {when}', '{n} words, changed {when}', { when: when(info.updatedAt) })}</span>
            </a>
            <button type="button" className="quiet" aria-label={`${t('Duplicate')} ${info.title || t('Untitled')}`} onClick={duplicate(info)}>{t('Duplicate')}</button>
            <button type="button" className="quiet" aria-label={`${t('Delete')} ${info.title || t('Untitled')}`} onClick={remove(info)}>{t('Delete')}</button>
          </li>
        ))}
      </ul>

      {removed.length > 0 && (
        <details className="removed">
          <summary>{t('Recently deleted')} ({removed.length})</summary>
          <p className="hint">{t('Kept for 30 days.')}</p>
          <ul className="documents">
            {removed.map((info) => (
              <li key={info.id}>
                <span className="document-title">{info.title || t('Untitled')}</span>
                <button type="button" className="quiet" aria-label={`${t('Restore')} ${info.title || t('Untitled')}`} onClick={restore(info)}>{t('Restore')}</button>
              </li>
            ))}
          </ul>
        </details>
      )}

      {canInstall && (
        <aside className="install">
          <p><Rich text={t('**Have it as an app on this device.** It gets its own window and icon, and works without internet. Your documents stay where they are.')} /></p>
          <button type="button" onClick={attempt(installation.ask)}>{t('Install Modulo Texts')}</button>
        </aside>
      )}
      {isSafari() && !isInstalled() && (
        <aside className="install">
          <p>
            <Rich text={t('**Safari may delete your documents** if you don’t visit for a week. Add this page to your Home Screen or Dock to prevent that. The installed app starts with its own empty library, so save documents as files first and open them there.')} />
          </p>
        </aside>
      )}
      {panel && <Settings key={panel} start={panel} onClose={() => setPanel(null)} />}
    </main>
  );
}
