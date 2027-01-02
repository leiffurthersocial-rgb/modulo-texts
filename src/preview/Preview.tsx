import type { PDFDocumentProxy } from 'pdfjs-dist';
import { useCallback, useEffect, useRef, useState, type MouseEvent } from 'react';
import type { PdfResult, Typesetter } from '../app/typesetter';
import type { ModuloEditor } from '../editor/editor';
import type { ModuloDocument } from '../schema/document';
import { counted, t } from '../i18n';
import { letterNear, lettersOfDocument, lettersOfPages, match, placeAt, positionOf, type DocumentLetters, type PageLetters, type PageText } from './follow';
import { drawPage, openPdf } from './pdf';

const PAUSE = 700;
/** How long the cursor has to rest before the preview follows. */
const REST = 250;

/** The words on all pages, and where they are. Null if a newer PDF came meanwhile. */
async function readPages(pdf: PDFDocumentProxy, isStale: () => boolean): Promise<PageText[] | null> {
  const pages: PageText[] = [];
  for (let number = 1; number <= pdf.numPages; number++) {
    const page = await pdf.getPage(number);
    const content = await page.getTextContent();
    if (isStale()) return null;
    const { width, height } = page.getViewport({ scale: 1 });
    pages.push({ width, height, items: content.items.flatMap((item) => ('str' in item && item.str ? [{ str: item.str, x: Number(item.transform[4]), y: Number(item.transform[5]), width: item.width, height: item.height }] : [])) });
  }
  return pages;
}

/** The line with the cursor: its page, and how far down and how high it is, as a share of the page. */
interface Mark { page: number; top: number; height: number }

/** Keeps the pages at the cursor, and brings the cursor to where a page is tapped. */
function useFollow(pdf: PDFDocumentProxy | null, editor: ModuloEditor | null) {
  const holder = useRef<HTMLDivElement>(null);
  const [read, setRead] = useState<{ pages: PageText[]; letters: PageLetters } | null>(null);
  const [mark, setMark] = useState<Mark | null>(null);
  const words = useRef<{ body: unknown; letters: DocumentLetters } | null>(null);
  const wordsOf = useCallback((of: ModuloEditor) => {
    const body = of.view.state.doc;
    if (words.current?.body !== body) words.current = { body, letters: lettersOfDocument(body) };
    return words.current.letters;
  }, []);

  useEffect(() => {
    if (!pdf) return;
    let stale = false;
    // Without it the preview still shows the pages.
    readPages(pdf, () => stale).then((pages) => pages && !stale && setRead({ pages, letters: lettersOfPages(pages) }), () => {});
    return () => {
      stale = true;
    };
  }, [pdf]);

  useEffect(() => {
    if (!read || !editor) return;
    let timer = 0;
    let before = -1;
    const follow = () => {
      if (editor.view.isDestroyed) return;
      const { $head } = editor.view.state.selection;
      const from = wordsOf(editor);
      const found = match(from, letterNear(from, $head), read.letters);
      if (found === null) return setMark(null);
      const { page, line } = placeAt(read.letters, found);
      const { items, height } = read.pages[page]!;
      const item = items[line]!;
      const next = { page, top: (height - item.y - item.height) / height, height: (item.height * 1.25) / height };
      setMark(next);
      if ($head.pos === before) return; // Only the cursor moves the pages, so that one can look around in them.
      before = $head.pos;
      const box = holder.current;
      const sheet = box?.children[page];
      if (!box || !(sheet instanceof HTMLElement)) return;
      const y = sheet.getBoundingClientRect().top - box.getBoundingClientRect().top + next.top * sheet.offsetHeight;
      if (y < 40 || y > box.clientHeight - 80) box.scrollTop += y - box.clientHeight / 3;
    };
    const later = () => {
      clearTimeout(timer);
      timer = window.setTimeout(follow, REST);
    };
    follow();
    const stop = editor.subscribe(later);
    return () => {
      clearTimeout(timer);
      stop();
    };
  }, [read, editor, wordsOf]);

  /** The place in the document that stands at a point of a page, given as shares of its width and height. */
  const find = (page: number, x: number, y: number): number | null => {
    if (!read?.pages[page] || !editor) return null;
    const letter = positionOf(read.letters, read.pages, page, x * read.pages[page].width, y * read.pages[page].height);
    const to = wordsOf(editor);
    const found = letter === null ? null : match(read.letters, letter, to);
    return found === null ? null : to.positions[found]!;
  };
  return { holder, mark, find };
}

/** The finished pages, made by the same engine and from the same file as the exported PDF. */
export function Preview({ document, typesetter, editor, onClose, onPlace }: { document: ModuloDocument; typesetter: Typesetter; editor: ModuloEditor | null; onClose: () => void; onPlace: (position: number) => void }) {
  const [pdf, setPdf] = useState<PDFDocumentProxy | null>(null);
  const [notes, setNotes] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(true);
  const first = useRef(true);
  const { holder, mark, find } = useFollow(pdf, editor);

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
        <p className="preview-hint">{t('Tap a page to go to that place in your text.')}</p>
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
      <div className="preview-pages" data-testid="preview-pages" ref={holder}>
        {pdf ? Array.from({ length: pdf.numPages }, (_, i) => <Page key={i} pdf={pdf} number={i + 1} mark={mark?.page === i ? mark : null} onTap={(x, y) => {
          const position = find(i, x, y);
          if (position !== null) onPlace(position);
        }} />) : !error && <div className="page-waiting" />}
      </div>
    </aside>
  );
}

/** Draws a page when it comes near the visible part. Far-away pages give their memory back. */
function Page({ pdf, number, mark, onTap }: { pdf: PDFDocumentProxy; number: number; mark: Mark | null; onTap: (x: number, y: number) => void }) {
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
      const { canvas, task } = drawPage(page, place.clientWidth);
      canvas.setAttribute('aria-label', t('Page {n}', { n: String(number) }));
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

  const tap = (event: MouseEvent<HTMLDivElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    onTap((event.clientX - box.left) / box.width, (event.clientY - box.top) / box.height);
  };
  return (
    <div className="preview-page" style={{ aspectRatio: `1 / ${ratio}` }} onClick={tap}>
      <div className="preview-drawing" ref={holder} />
      {mark && <span className="preview-mark" data-testid="preview-mark" style={{ top: `${mark.top * 100}%`, height: `${mark.height * 100}%` }} />}
    </div>
  );
}
