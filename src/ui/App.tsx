import { useCallback, useEffect, useRef, useState } from 'react';
import { DocumentSession } from '../app/session';
import { Store } from '../storage/store';
import { EditorScreen } from './EditorScreen';
import { Library } from './Library';

const documentInAddress = () => /^#\/document\/([\w-]+)$/.exec(location.hash)?.[1] ?? null;

export function App() {
  const [store, setStore] = useState<Store | null>(null);
  const [session, setSession] = useState<DocumentSession | null>(null);
  const [id, setId] = useState(documentInAddress);
  const [error, setError] = useState<string | null>(null);
  const isNew = useRef(false);

  useEffect(() => {
    Store.open().then(
      (opened) => {
        setStore(opened);
        void opened.cleanUp().catch(() => {}); // Only housekeeping. It runs again next time.
      },
      () => setError('This browser doesn’t let Modulo Texts store documents. Private windows often don’t. Try a normal window.'),
    );
    const moved = () => setId(documentInAddress());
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

  const open = useCallback((next: string, fresh = false) => {
    isNew.current = fresh;
    setError(null);
    location.hash = `#/document/${next}`;
  }, []);
  const leave = useCallback(async () => {
    await session?.flush();
    isNew.current = false;
    location.hash = '';
  }, [session]);

  if (!store) return error ? <main className="library"><h1>Modulo Texts</h1><p className="notice is-error" role="alert">{error}</p></main> : null;
  if (!id) return <Library store={store} notice={error} onOpen={open} />;
  return session ? <EditorScreen key={session.id} store={store} session={session} isNew={isNew.current} onLeave={() => void leave()} /> : null;
}
