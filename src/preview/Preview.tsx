import type { PDFDocumentLoadingTask, PDFDocumentProxy } from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url';
import { useEffect, useRef, useState } from 'react';
import type { PdfResult, Typesetter } from '../app/typesetter';
import type { ModuloDocument } from '../schema/document';
import { counted, t } from '../i18n';

const PAUSE = 700;

async function openPdf(pdf: Uint8Array): Promise<PDFDocumentLoadingTask> {
  const { getDocument, GlobalWorkerOptions } = await import('pdfjs-dist/legacy/build/pdf.mjs');
  GlobalWorkerOptions.workerSrc = workerUrl;
  return getDocument({ data: pdf.slice() }); // PDF.js takes ownership of what it is given
}

/** The finished pages, made by the same engine and from the same file as the exported PDF. */
export function Preview({ document, typesetter, onClose }: { document: ModuloDocument; typesetter: Typesetter; onClose: () => void }) {
  const [pdf, setPdf] = useState<PDFDocumentProxy | null>(null);
  const [notes, setNotes] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(true);
  const first = useRef(true);

  useEffect(() => {
    let stale = false;
    setBusy(true);
    const timer = setTimeout(async () => {
      first.current = false;
      try {
        const result: PdfResult | null = await typesetter.make(document);
        if (stale || !result) return;
        const task = await openPdf(result.pdf);
        const opened = await task.promise;
        if (stale) return void task.destroy();
        setPdf((before) => {
          // The old pages stay visible until the new ones are drawn.
          if (before) setTimeout(() => void before.loadingTask.destroy(), 3000);
          return opened;
        });
        setNotes(result.notes);
        setError(null);
      } catch (reason) {
        if (!stale) setError(reason instanceof Error ? reason.message : String(reason));
      }
      if (!stale) setBusy(false);
    }, first.current ? 0 : PAUSE);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [document, typesetter]);

  return (
    <aside className="preview" aria-label={t('Page preview')}>
      <header>
        <p role="status" data-testid="preview-status">
          {error ? t('The preview could not be made') : pdf ? `${counted(pdf.numPages, '{n} page', '{n} pages')}${busy ? `, ${t('updating')}` : ''}` : t('Typesetting')}
        </p>
        <button type="button" className="quiet" onClick={onClose}>
          {t('Close')}
        </button>
      </header>
      {error && <p className="notice is-error">{error}</p>}
      {notes.length > 0 && (
        <ul className="notice">
          {notes.map((note) => (
            <li key={note}>{note}</li>
          ))}
        </ul>
      )}
      <div className="preview-pages" data-testid="preview-pages">
        {pdf ? Array.from({ length: pdf.numPages }, (_, i) => <Page key={i} pdf={pdf} number={i + 1} />) : !error && <div className="page-waiting" />}
      </div>
    </aside>
  );
}

/** Draws a page when it comes near the visible part. Far-away pages give their memory back. */
function Page({ pdf, number }: { pdf: PDFDocumentProxy; number: number }) {
  const holder = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(false);
  const [ratio, setRatio] = useState(Math.SQRT2);

  useEffect(() => {
    const watcher = new IntersectionObserver(([entry]) => setNear(entry!.isIntersecting), { rootMargin: '900px 0px' });
    watcher.observe(holder.current!);
    return () => watcher.disconnect();
  }, []);

  useEffect(() => {
    const place = holder.current!;
    if (!near) {
      const old = place.querySelector('canvas');
      if (old) old.width = old.height = 0; // Safari only frees a canvas once it is empty.
      old?.remove();
      return;
    }
    let cancel: (() => void) | undefined;
    let stale = false;
    void (async () => {
      const page = await pdf.getPage(number);
      if (stale) return;
      const plain = page.getViewport({ scale: 1 });
      setRatio(plain.height / plain.width);
      const scale = (place.clientWidth * Math.min(window.devicePixelRatio, 2)) / plain.width;
      const viewport = page.getViewport({ scale });
      const canvas = document.createElement('canvas');
      canvas.width = Math.ceil(viewport.width);
      canvas.height = Math.ceil(viewport.height);
      canvas.setAttribute('role', 'img');
      canvas.setAttribute('aria-label', `Page ${number}`);
      const task = page.render({ canvas, viewport });
      cancel = () => task.cancel();
      await task.promise;
      if (!stale) place.replaceChildren(canvas);
    })().catch((error: unknown) => {
      if (!stale) console.error(error);
    });
    return () => {
      stale = true;
      cancel?.();
    };
  }, [pdf, number, near]);

  return <div className="preview-page" ref={holder} style={{ aspectRatio: `1 / ${ratio}` }} />;
}
