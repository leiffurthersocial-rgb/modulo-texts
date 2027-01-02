import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import type { DocumentSession } from '../../app/session';
import type { PdfResult, Typesetter } from '../../app/typesetter';
import type { ModuloEditor } from '../../editor/editor';
import { currentFigure, linkRange, setDescription, setLink, toAddress } from '../../editor/insert';
import { checkDocument } from '../../checks/checks';
import { asCopy } from '../../app/copy';
import { downloadFile, shareFile } from '../../export/deliver';
import { documentTitle, parseDocument } from '../../schema/document';
import { fileName } from '../../storage/files';
import type { Store, Version } from '../../storage/store';
import { ACTIONS, keysOf, searchActions, showKeys, usable, type Action, type Host } from '../actions';
import { drawPage, openPdf } from '../../preview/pdf';
import { Dialog, Picker } from '../parts';
import { counted, formatDate, t } from '../../i18n';

const isTouch = () => navigator.maxTouchPoints > 0;

export function Palette({ editor, onClose, onRun }: { editor: ModuloEditor; onClose: () => void; onRun: (action: Action) => void }) {
  const [query, setQuery] = useState('');
  const available = useMemo(() => usable(ACTIONS, editor.writing.state).filter((action) => action.id !== 'palette'), [editor]);
  return (
    <Dialog title={t('Find an action')} className="palette" onClose={onClose}>
      <Picker
        items={searchActions(available, query)}
        placeholder={t('Type what you want to do')}
        empty={t('Nothing found. Try another word.')}
        onSearch={setQuery}
        onPick={onRun}
        keyOf={(action) => action.id}
        render={(action) => (
          <>
            <span>{action.name}</span>
            {action.keys && <kbd>{showKeys(action.keys)}</kbd>}
          </>
        )}
      />
    </Dialog>
  );
}

const typed = (): [string, string][] => [
  [t('# and a space'), t('Heading 1, with ## and ### for the smaller ones')],
  [t('- and a space'), t('Bulleted list')],
  [t('1. and a space'), t('Numbered list')],
  [t('> and a space'), t('Quote')],
  [t('``` and a space'), t('Code block')],
  [t('**bold**  *italic*  `code`'), t('Formatting')],
  ['$x^2$', t('Formula in the text')],
  [t('$$ and a space'), t('Equation')],
  ['/', t('Insert menu')],
  ['@', t('Refer to an equation, figure, table or section, or cite a source')],
];

export function Shortcuts({ onClose }: { onClose: () => void }) {
  const groups = (['Style', 'Format', 'Insert', 'Document'] as const).map((group) => ({
    group, actions: ACTIONS.filter((action) => action.group === group && action.keys),
  }));
  return (
    <Dialog title={t('Keyboard shortcuts')} className="wide" onClose={onClose}>
      <div className="shortcut-columns">
        {groups.map(({ group, actions }) => (
          <section key={group}>
            <h3>{t(group)}</h3>
            <dl>
              {actions.map((action) => (
                <div key={action.id}>
                  <dt>{action.name}</dt>
                  <dd>{keysOf(action).map((keys, i) => <Fragment key={keys}>{i > 0 && ` ${t('or')} `}<kbd>{showKeys(keys)}</kbd></Fragment>)}</dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
        <section>
          <h3>{t('While typing')}</h3>
          <dl>
            {typed().map(([keys, name]) => (
              <div key={keys}>
                <dt>{name}</dt>
                <dd><kbd>{keys}</kbd></dd>
              </div>
            ))}
          </dl>
        </section>
      </div>
    </Dialog>
  );
}

const when = (time: number) => formatDate(time, { dateStyle: 'medium', timeStyle: 'short' });

export function Versions({ store, session, editor, onOpen, onClose }: { store: Store; session: DocumentSession; editor: ModuloEditor; onOpen: (id: string) => void; onClose: () => void }) {
  const [versions, setVersions] = useState<Omit<Version, 'saved'>[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    store.versions(session.id).then(setVersions, (reason: unknown) => setError(String(reason)));
  }, [store, session]);
  const restore = async (key: number) => {
    try {
      const version = await store.loadVersion(key);
      if (!version) throw new Error(t('This version is no longer stored.'));
      const { body, settings, bibliography } = parseDocument(version.saved);
      await session.keepVersion();
      editor.restore(body, settings);
      session.setBibliography(bibliography);
      onClose();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    }
  };
  const openCopy = async (key: number, time: number) => {
    try {
      const version = await store.loadVersion(key);
      if (!version) throw new Error(t('This version is no longer stored.'));
      onOpen((await store.create(asCopy(version.saved, when(time)))).id);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    }
  };
  return (
    <Dialog title={t('Earlier versions')} className="side" onClose={onClose}>
      <p className="hint">{t('To look at a version first, open it as a document of its own. A version is kept about every ten minutes while you write. Before you restore one, the current text is kept as a version too.')}</p>
      {error && <p className="notice is-error">{error}</p>}
      {versions?.length === 0 && <p>{t('No earlier versions yet.')}</p>}
      <ul className="versions">
        {versions?.map(({ key, at, words }) => (
          <li key={key}>
            <span>{when(at)}<small>{counted(words, '{n} word', '{n} words')}</small></span>
            <button type="button" className="quiet" onClick={() => void openCopy(key, at)}>{t('Open a copy')}</button>
            <button type="button" disabled={!session.getState().writable} onClick={() => void restore(key)}>{t('Restore')}</button>
          </li>
        ))}
      </ul>
    </Dialog>
  );
}

/** Words that stand in for a picture when somebody can't see it. */
export function DescribeDialog({ editor, onClose }: { editor: ModuloEditor; onClose: () => void }) {
  const [text, setText] = useState(String(currentFigure(editor.state)?.node.attrs.alt ?? ''));
  return (
    <Dialog title={t('Describe the picture')} onClose={onClose}>
      <form onSubmit={(event) => { event.preventDefault(); onClose(); editor.run(setDescription(text)); }}>
        <p className="hint">{t('Read out to people who can’t see the picture, here and in the PDF. Without it, they hear the caption.')}</p>
        <label className="field stacked"><span>{t('Description')}</span><input type="text" value={text} onChange={(event) => setText(event.target.value)} /></label>
        <div className="dialog-actions"><button type="submit" className="primary">{t('Save')}</button></div>
      </form>
    </Dialog>
  );
}

export function LinkDialog({ editor, onClose }: { editor: ModuloEditor; onClose: () => void }) {
  const range = linkRange(editor.writing.state);
  const [address, setAddress] = useState(range?.href ?? '');
  const wrong = address.trim() !== '' && !toAddress(address);
  if (!range) {
    return (
      <Dialog title={t('Link')} onClose={onClose}>
        <p>{t('Select the words that should become a link first.')}</p>
      </Dialog>
    );
  }
  const apply = (value: string) => {
    onClose();
    editor.run(setLink(value));
  };
  return (
    <Dialog title={t('Link')} onClose={onClose}>
      <form onSubmit={(event) => { event.preventDefault(); if (!wrong) apply(address); }}>
        <label className="field stacked">
          <span>{t('Address')}</span>
          <input type="text" inputMode="url" autoFocus autoComplete="off" autoCorrect="off" autoCapitalize="off" spellCheck={false} placeholder="example.org" value={address} onChange={(event) => setAddress(event.target.value)} aria-invalid={wrong} />
        </label>
        {wrong && <p className="notice is-error">{t('This isn’t a web or email address.')}</p>}
        <div className="dialog-actions">
          {range.href && <button type="button" onClick={() => apply('')}>{t('Remove link')}</button>}
          <button type="submit" className="primary" disabled={wrong || !address.trim()}>{t('Set link')}</button>
        </div>
      </form>
    </Dialog>
  );
}

/** The first page as it will be printed, so that one sees what is about to be sent. */
function FirstPage({ pdf, onCount }: { pdf: Uint8Array; onCount: (pages: number) => void }) {
  const place = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let stale = false;
    let close: (() => void) | undefined;
    void (async () => {
      const task = await openPdf(pdf);
      close = () => void task.destroy();
      const opened = await task.promise;
      if (stale) return;
      onCount(opened.numPages);
      const page = await opened.getPage(1);
      if (stale || !place.current) return;
      const drawing = drawPage(page, place.current.clientWidth);
      drawing.canvas.setAttribute('aria-label', t('Page {n}', { n: '1' }));
      await drawing.task.promise;
      if (!stale) place.current?.replaceChildren(drawing.canvas);
    })().catch(() => {}).finally(() => stale && close?.()); // The PDF is fine without its picture.
    return () => {
      stale = true;
      close?.();
    };
  }, [pdf, onCount]);
  return <div ref={place} className="export-drawing" />;
}

/** The PDF is made first, because Safari only opens the share sheet straight after a tap. */
export function ExportDialog({ session, typesetter, host, onClose, onCheck }: { session: DocumentSession; typesetter: Typesetter; host: Host; onClose: () => void; onCheck: () => void }) {
  const [pages, setPages] = useState<number | null>(null);
  const [result, setResult] = useState<PdfResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const document = useRef(session.getState().document).current;
  const name = fileName(documentTitle(document.body), 'pdf');
  const issues = useMemo(() => checkDocument(document).length, [document]);

  useEffect(() => {
    let stale = false;
    const make = async () => {
      // The preview may ask for a newer PDF at the same moment and replace this request. Then ask again.
      for (let attempt = 0; attempt < 5 && !stale; attempt++) {
        const made = await typesetter.make(document);
        if (made) return made;
      }
      throw new Error(t('The PDF could not be made. Close this and try again.'));
    };
    make().then((made) => !stale && setResult(made), (reason: unknown) => !stale && setError(reason instanceof Error ? reason.message : String(reason)));
    return () => void (stale = true);
  }, [document, typesetter]);

  const file = useMemo(() => result && new File([result.pdf], name, { type: 'application/pdf' }), [result, name]);
  const canShare = file !== null && !!navigator.canShare?.({ files: [file] });
  const share = async () => {
    const outcome = await shareFile(file!);
    if (outcome.status === 'shared') onClose();
    else if (outcome.status === 'failed') setMessage(t('Sharing didn’t work ({reason}). Try Download instead.', { reason: outcome.reason }));
  };
  const shareFirst = canShare && isTouch();
  return (
    <Dialog title={t('Export PDF')} className="export" onClose={onClose}>
      <div className={`export-page ${result ? '' : 'is-waiting'}`}>{result && <FirstPage pdf={result.pdf} onCount={setPages} />}</div>
      <div className="export-about">
      {error ? (
        <p className="notice is-error">{error}</p>
      ) : (
        <p data-testid="export-status" role="status">{file ? <><b>{name}</b><br />{pages !== null && `${counted(pages, '{n} page', '{n} pages')}, `}{Math.max(1, Math.round(file.size / 1024))} KB</> : t('Typesetting the document. The first time takes a few seconds.')}</p>
      )}
      {result && result.notes.length > 0 && (
        <ul className="notice">{result.notes.map((note) => <li key={note}>{note}</li>)}</ul>
      )}
      {message && <p className="notice is-error">{message}</p>}
      {issues > 0 && <p className="export-check">{counted(issues, 'One thing is worth checking before you hand this in.', '{n} things are worth checking before you hand this in.')} <button type="button" className="quiet" onClick={onCheck}>{t('Show')}</button></p>}
      <div className="dialog-actions">
        {canShare && <button type="button" className={shareFirst ? 'primary' : ''} onClick={() => void share()}>{t('Share')}</button>}
        <button type="button" className={shareFirst ? '' : 'primary'} disabled={!file} onClick={() => { downloadFile(file!); onClose(); }}>{t('Download')}</button>
      </div>
      <p className="export-others">
        {t('Or save it as')}
        <button type="button" className="quiet" onClick={() => { onClose(); host.saveFile(); }}>{t('Modulo file')}</button>
        <button type="button" className="quiet" onClick={() => { onClose(); host.saveSource('latex'); }}>LaTeX</button>
        <button type="button" className="quiet" onClick={() => { onClose(); host.saveSource('markdown'); }}>Markdown</button>
      </p>
      </div>
    </Dialog>
  );
}
