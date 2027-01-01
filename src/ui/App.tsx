import { useCallback, useEffect, useRef, useState } from 'react';
import { DocumentSession } from '../app/session';
import { allDrafts } from '../storage/autosave';
import { local } from '../storage/local';
import { Store } from '../storage/store';
import { EditorScreen } from './EditorScreen';
import { Library, type OpenOptions } from './Library';
import { usePreferences } from '../app/preferences';
import { t } from '../i18n';

/** Whether a document is open, here or in another window. If that can't be found out, one might be. */
async function anyOpen(): Promise<boolean> {
  const held = await navigator.locks?.query().then(({ held }) => held, () => undefined);
  return held?.some(({ name }) => name?.startsWith('modulo-document-')) ?? true;
}

const documentInAddress = () => /^#\/document\/([\w-]+)$/.exec(location.hash)?.[1] ?? null;

export function App() {
  // Draws everything anew when the language of the app changes.
  const { appLanguage } = usePreferences();
  useEffect(() => void (document.documentElement.lang = appLanguage), [appLanguage]);
  const [store, setStore] = useState<Store | null>(null);
  const [session, setSession] = useState<DocumentSession | null>(null);
  const [id, setId] = useState(documentInAddress);
  const [error, setError] = useState<string | null>(null);
  const isNew = useRef(false);
  const notice = useRef<string | null>(null);
  const notes = useRef<readonly string[]>([]);
  const current = useRef<DocumentSession | null>(null);
  useEffect(() => void (current.current = session), [session]);

  useEffect(() => {
    Store.open().then(
      (opened) => {
        setStore(opened);
        // Only housekeeping. If it fails, it runs again next time.
        void anyOpen().then((open) => opened.cleanUp({ drafts: allDrafts(local), open })).catch(() => {});
      },
      () => setError(t('This browser doesn’t let Modulo Texts store documents. Private windows often don’t. Try a normal window.')),
    );
    const moved = () => {
      const open = current.current;
      if (open && open.id !== documentInAddress() && !open.leaving() && !confirm(t('Your latest changes can’t be saved on this device and will be lost. Leave anyway?'))) {
        history.replaceState(null, '', `#/document/${open.id}`);
        return;
      }
      setId(documentInAddress());
    };
    window.addEventListener('hashchange', moved);
    return () => window.removeEventListener('hashchange', moved);
  }, []);

  useEffect(() => {
    if (!store || !id) return;
    let opened: DocumentSession | null = null;
    let gone = false;
    DocumentSession.open(store, id).then(
      (result) => {
        opened = result;
        if (gone) void result.close();
        else setSession(result);
      },
      (reason: unknown) => {
        if (gone) return;
        setError(reason instanceof Error ? reason.message : String(reason));
        location.hash = '';
      },
    );
    return () => {
      gone = true;
      setSession(null);
      void opened?.close();
    };
  }, [store, id]);

  const open = useCallback((next: string, { isNew: fresh = false, notice: about = null, notes: found = [] }: OpenOptions = {}) => {
    isNew.current = fresh;
    notice.current = about;
    notes.current = found;
    setError(null);
    location.hash = `#/document/${next}`;
  }, []);
  const leave = useCallback(async () => {
    await session?.flush();
    isNew.current = false;
    notice.current = null;
    notes.current = [];
    location.hash = '';
  }, [session]);

  if (!store) return error ? <main className="library"><h1>Modulo Texts</h1><p className="notice is-error" role="alert">{error}</p></main> : null;
  if (!id) return <Library store={store} notice={error} onOpen={open} />;
  return session ? <EditorScreen key={session.id} store={store} session={session} isNew={isNew.current} notice={notice.current} notes={notes.current} onOpen={open} onLeave={() => void leave()} /> : null;
}
