import { Check } from './panels/Check';
import { Settings } from './panels/Settings';
import { Sources } from './panels/Sources';
import { Selection } from 'prosemirror-state';
import { flushSync } from 'react-dom';
import { isInTable } from 'prosemirror-tables';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { ImageCache, importImage } from '../app/images';
import { sourceFile } from '../app/sourceFile';
import type { DocumentSession } from '../app/session';
import { Typesetter, usedAssets } from '../app/typesetter';
import { STYLES, activeStyle } from '../editor/commands';
import { ModuloEditor } from '../editor/editor';
import { emptyLine } from '../editor/emptyLine';
import { fillFigure, insertFigure } from '../editor/insert';
import { mathFieldKey } from '../editor/mathField';
import { offerReference } from '../editor/plugins/suggest';
import { downloadFile, shareFile } from '../export/deliver';
import { Preview } from '../preview/Preview';
import { documentTitle, serializeDocument } from '../schema/document';
import { fileName, writeDocumentFile } from '../storage/files';
import { preferences, usePreferences } from '../app/preferences';
import { places } from '../storage/places';
import type { Store } from '../storage/store';
import { layoutFor } from '../template/layout';
import { ACTIONS, isShortcut, keysOf, type Host, type Panel } from './actions';
import { Bar, StyleItems, runAction } from './Bar';
import { MathPanel } from './MathPanel';
import { ObjectBar } from './ObjectBar';
import { DescribeDialog, ExportDialog, LinkDialog, Palette, Shortcuts, Versions } from './panels/Panels';
import { FindBar } from './FindBar';
import { Menu } from './parts';
import { pageStyle } from './pageStyle';
import { LeaveCode, SelectionBar } from './SelectionBar';
import { TableBar } from './TableBar';
import { SuggestMenu } from './SuggestMenu';
import { useResize } from './useResize';
import { t } from '../i18n';
import { withSources } from '../citations/doi';

/** On a touch device, files go through the share sheet, which also offers Files. */
async function deliver(file: File): Promise<string | null> {
  if (navigator.maxTouchPoints > 0) {
    const { status } = await shareFile(file);
    if (status === 'shared' || status === 'cancelled') return null;
  }
  downloadFile(file);
  return t('“{name}” is in your downloads.', { name: file.name });
}

interface Props {
  store: Store;
  session: DocumentSession;
  isNew: boolean;
  /** Something to say about the document when it opens. */
  notice: string | null;
  /** What its file had that deserves a look. */
  notes: readonly string[];
  onOpen: (id: string) => void;
  onLeave: () => void;
}

export function EditorScreen({ store, session, isNew, notice, notes: given, onOpen, onLeave }: Props) {
  const { save, writable, document: current } = useSyncExternalStore(session.subscribe, session.getState);
  const [editor, setEditor] = useState<ModuloEditor | null>(null);
  const [panel, setPanel] = useState<Panel | null>(null);
  /** What was typed behind the @ sign when the sources are opened from there. */
  const [wanted, setWanted] = useState<string | null>(null);
  const [notes, setNotes] = useState(given);
  const [previewOpen, setPreviewOpen] = useState(false);
  const { zoom, spelling, appLanguage } = usePreferences();
  const [message, setMessage] = useState(session.notice ?? notice);
  const place = useRef<HTMLDivElement>(null);
  const frame = useRef<HTMLDivElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  /** Whether the next picture is for a figure that is there already. */
  const filling = useRef(false);
  const images = useMemo(() => new ImageCache(store), [store]);
  const typesetter = useMemo(() => new Typesetter(store), [store]);

  const addImages = useCallback(async (view: ModuloEditor, files: File[], pos: number | null, fill = false) => {
    for (const file of files) {
      try {
        const asset = await importImage(file);
        await store.addAsset(asset);
        if (pos !== null) view.run((state, dispatch) => (dispatch?.(state.tr.setSelection(Selection.near(state.doc.resolve(pos)))), true));
        // Small pictures keep their size instead of being blown up.
        const width = asset.width < 500 && asset.type !== 'image/svg+xml' ? 40 : 70;
        if (!(fill && file === files[0] && view.run(fillFigure({ asset: asset.id, width })))) view.run(insertFigure({ asset: asset.id, width }));
      } catch (error) {
        setMessage(error instanceof Error ? error.message : String(error));
      }
    }
  }, [store]);

  useLayoutEffect(() => {
    const { document: start, writable: canWrite } = session.getState();
    const created: ModuloEditor = new ModuloEditor({
      place: place.current!,
      body: start.body,
      settings: start.settings,
      bibliography: start.bibliography,
      images: images.url,
      typography: () => preferences.get().typography,
      spelling: preferences.get().spelling,
      onPictureWanted: () => {
        filling.current = true;
        picker.current?.click();
      },
      onImages: (files, pos) => void addImages(created, files, pos),
      onSettings: (settings) => session.setSettings(settings),
      onChange: (body) => session.setBody(body),
      onNotice: setMessage,
      onSources: (added) => session.setBibliography(withSources(session.getState().document.bibliography, added)),
    });
    created.setEditable(canWrite);
    setEditor(created);
    if (isNew) created.focusStart();
    else created.goTo(Math.min(places.get(session.id), start.body.content.size));
    return () => {
      places.set(session.id, created.state.selection.from);
      created.destroy();
      images.dispose();
      typesetter.stop();
    };
  }, [session, images, typesetter, addImages, isNew]);

  useEffect(() => editor?.setSettings(current.settings), [editor, current.settings]);
  useEffect(() => editor?.setBibliography(current.bibliography), [editor, current.bibliography]);
  useEffect(() => editor?.setEditable(writable), [editor, writable]);
  useEffect(() => editor?.setSpelling(spelling), [editor, spelling]);
  // The hints on the page are in the language of the app.
  useEffect(() => editor?.relabel(), [editor, appLanguage]);

  useEffect(() => {
    const hidden = () => {
      if (document.visibilityState !== 'hidden') return;
      if (editor) places.set(session.id, editor.state.selection.from);
      session.leaving();
    };
    const closing = (event: BeforeUnloadEvent) => {
      if (!session.leaving()) event.preventDefault();
    };
    document.addEventListener('visibilitychange', hidden);
    window.addEventListener('pagehide', session.leaving);
    window.addEventListener('beforeunload', closing);
    return () => {
      window.removeEventListener('beforeunload', closing);
      document.removeEventListener('visibilitychange', hidden);
      window.removeEventListener('pagehide', session.leaving);
    };
  }, [session, editor]);

  useEffect(() => {
    document.title = `${documentTitle(current.body) || t('Untitled')} – Modulo Texts`;
  }, [current.body]);

  const [done, setDone] = useState<string | null>(null);
  useEffect(() => {
    if (!done) return;
    const timer = setTimeout(() => setDone(null), 5000);
    return () => clearTimeout(timer);
  }, [done]);
  const saveFile = useCallback(async () => {
    const { document: now } = session.getState();
    const assets = [...(await store.assets(usedAssets(now.body))).values()];
    const bytes = writeDocumentFile(serializeDocument(now), assets);
    setDone(await deliver(new File([bytes], fileName(documentTitle(now.body), 'modulo'), { type: 'application/octet-stream' })));
  }, [session, store]);

  const saveSource = useCallback(async (format: 'latex' | 'markdown') => {
    const { document: now } = session.getState();
    const file = await sourceFile(now, format, await store.assets(usedAssets(now.body)));
    setDone(await deliver(file.file));
    setMessage(file.notes.length ? file.notes.join(' ') : null);
  }, [session, store]);

  const host = useMemo<Host>(() => ({
    open: (next, about) => {
      setWanted(about ?? null);
      if (next !== 'reference') return setPanel(next);
      editor?.run(offerReference);
    },
    togglePreview: () => {
      setPreviewOpen((open) => !open);
      editor?.focus();
    },
    pickImage: () => {
      filling.current = false;
      picker.current?.click();
    },
    replaceImage: () => {
      filling.current = true;
      picker.current?.click();
    },
    saveFile: () => void saveFile(),
    saveSource: (format) => void saveSource(format),
    toToolbar: () => {
      if (document.activeElement?.closest('.bar')) editor?.focus();
      else document.querySelector<HTMLElement>('.bar-tools .style-button')?.focus();
    },
    leave: onLeave,
  }), [editor, saveFile, saveSource, onLeave]);

  // Shortcuts of the screen also work while the cursor is in a field or a menu.
  useEffect(() => {
    if (!editor) return;
    const onKey = (event: KeyboardEvent) => {
      const action = event.isComposing ? undefined : ACTIONS.find((candidate) => candidate.host && keysOf(candidate).some((keys) => isShortcut(event, keys)));
      if (action) runAction(action, editor, host);
      else if (event.key === 'Escape' && (event.target as HTMLElement).closest?.('.bar') && !document.querySelector('.menu')) editor.focus();
      else return;
      event.preventDefault();
      event.stopPropagation();
    };
    // Before the text sees the keys, which would take Shift and E for E alone.
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [editor, host]);

  const closePanel = () => {
    // The text can't take the focus while a dialog is still there. iPadOS only allows it during the tap itself.
    flushSync(() => setPanel(null));
    editor?.focus();
  };
  const [taking, setTaking] = useState(false);
  const takeOver = async () => {
    setTaking(true);
    try {
      const fresh = await session.takeOver();
      editor?.reset(fresh.body);
      setMessage(session.notice);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : String(error));
    }
    setTaking(false);
  };
  const copyElsewhere = async () => {
    try {
      location.hash = `#/document/${await session.moveToNew()}`;
    } catch (error) {
      setMessage(error instanceof Error ? error.message : String(error));
    }
  };

  // Beside the pages, so that both can be seen.
  const beside = previewOpen ? 'is-left' : '';
  const layout = useMemo(() => layoutFor(current.settings), [current.settings]);
  return (
    <div
      className={`screen ${previewOpen ? 'with-preview' : ''}`}
      // A file dropped beside the text would otherwise replace the whole app.
      onDragOver={(event) => event.dataTransfer.types.includes('Files') && event.preventDefault()}
      onDrop={(event) => {
        if (event.defaultPrevented || !event.dataTransfer.files.length) return;
        event.preventDefault();
        const pictures = [...event.dataTransfer.files].filter((file) => file.type.startsWith('image/'));
        if (editor && pictures.length) void addImages(editor, pictures, null);
        else setMessage(t('Only pictures can be dropped into a document.'));
      }}
    >
      {editor && <LiveBar editor={editor} host={host} save={save} previewOpen={previewOpen} />}
      <div className="banners">
        {!writable && save.kind !== 'conflict' && (
          <div className="banner" role="alert">
            <p>{save.kind === 'failed' ? t('This document is now open in another window, but your last changes here could not be saved.') : t('This document is open in another window. You can read it here.')}</p>
            {save.kind === 'failed' && <button type="button" onClick={() => void saveFile()}>{t('Save a copy as a file')}</button>}
            <button type="button" disabled={taking} onClick={() => void takeOver()}>{taking ? t('One moment…') : t('Edit here instead')}</button>
          </div>
        )}
        {save.kind === 'conflict' && (
          <div className="banner" role="alert">
            <p>{t('This document was changed somewhere else, so your latest changes can’t be saved over it.')}</p>
            <button type="button" onClick={() => void copyElsewhere()}>{t('Keep mine as a new document')}</button>
          </div>
        )}
        {writable && save.kind === 'failed' && (
          <div className="banner" role="alert">
            <p>{t('Your changes can’t be saved on this device right now: {reason} Saving is tried again every few seconds.', { reason: save.message })}</p>
            <button type="button" onClick={() => void saveFile()}>{t('Save a copy as a file')}</button>
          </div>
        )}
        {notes.length > 0 && (
          <div className="banner is-calm" role="status">
            <div>
              <p>{t('Worth checking in this document:')}</p>
              <ul>{notes.map((note) => <li key={note}>{note}</li>)}</ul>
            </div>
            <button type="button" onClick={() => setNotes([])}>OK</button>
          </div>
        )}
        {message && (
          <div className="banner is-calm" role="status">
            <p>{message}</p>
            <button type="button" onClick={() => setMessage(null)}>OK</button>
          </div>
        )}
      </div>
      <div className="toast" role="status">{done && <p>{done}</p>}</div>
      <main className="desk">
        <div className="sheet-frame" ref={frame} style={pageStyle(layout, zoom)}>
          <div className="sheet" ref={place} data-template={current.settings.template} onClick={(event) => event.target === place.current && editor?.continueBelow(event.clientY)} />
          {editor && writable && <OnPage editor={editor} frame={frame} host={host} session={session} />}
        </div>
      </main>
      {previewOpen && <Preview document={current} typesetter={typesetter} editor={editor} onClose={host.togglePreview} onPlace={(position) => {
        // A narrow window shows either the pages or the text.
        if (editor && !editor.view.dom.offsetParent) flushSync(() => setPreviewOpen(false));
        editor?.goTo(position);
      }} />}

      <input ref={picker} type="file" accept="image/*" multiple hidden aria-label={t('Choose images')} onChange={(event) => {
        const files = [...(event.target.files ?? [])];
        event.target.value = '';
        if (editor) void addImages(editor, files, null, filling.current);
      }} />

      {editor && panel === 'palette' && <Palette editor={editor} onClose={closePanel} onRun={(action) => { closePanel(); runAction(action, editor, host); }} />}
      {panel === 'shortcuts' && <Shortcuts onClose={closePanel} />}
      {(panel === 'settings' || panel === 'tutorials') && <Settings key={panel} start={panel === 'tutorials' ? 'tutorials' : 'look'} className={beside} settings={current.settings} writable={writable} onChange={(settings) => editor?.changeSettings(settings)} onClose={closePanel} />}
      {editor && panel === 'find' && <FindBar editor={editor} writable={writable} className={beside} onClose={closePanel} />}
      {editor && panel === 'check' && <Check document={current} editor={editor} className={beside} onClose={closePanel} />}
      {editor && panel === 'versions' && <Versions store={store} session={session} editor={editor} onOpen={onOpen} onClose={closePanel} />}
      {editor && panel === 'describe' && <DescribeDialog editor={editor} onClose={closePanel} />}
      {editor && panel === 'sources' && <Sources editor={editor} session={session} wantedTitle={wanted} onClose={closePanel} />}
      {editor && panel === 'link' && <LinkDialog editor={editor} onClose={closePanel} />}
      {panel === 'export' && <ExportDialog session={session} typesetter={typesetter} host={host} onClose={closePanel} onCheck={() => setPanel('check')} />}
    </div>
  );
}

const useEditorState = (editor: ModuloEditor) => useSyncExternalStore(editor.subscribe, () => editor.state);

function LiveBar(props: Omit<Parameters<typeof Bar>[0], 'state'>) {
  useEditorState(props.editor);
  const state = useSyncExternalStore(props.editor.subscribe, () => props.editor.writing.state);
  return <Bar {...props} state={state} />;
}

/** What is drawn on top of the page: the style name in the margin, the formula field and the typing menus. */
function OnPage({ editor, frame, host, session }: { editor: ModuloEditor; frame: React.RefObject<HTMLDivElement | null>; host: Host; session: DocumentSession }) {
  const state = useEditorState(editor);
  useSyncExternalStore(editor.subscribe, () => editor.writing.state);
  const mathOpen = mathFieldKey.getState(state)!.pos !== null;
  const { settings: { language }, bibliography } = session.getState().document;
  return (
    <>
      {!mathOpen && <MarginMark editor={editor} frame={frame} host={host} />}
      {!mathOpen && <SelectionBar editor={editor} frame={frame} host={host} />}
      {!mathOpen && <TableBar editor={editor} frame={frame} host={host} />}
      {!mathOpen && <ObjectBar editor={editor} frame={frame} host={host} bibliography={bibliography} />}
      {!mathOpen && <LeaveCode editor={editor} frame={frame} />}
      <MathPanel editor={editor} state={state} frame={frame} />
      <SuggestMenu editor={editor} state={state} host={host} language={language} bibliography={bibliography} />
    </>
  );
}

/** Names the style of the current line in the margin beside it, where an editor would pencil a note. */
function MarginMark({ editor, frame, host }: { editor: ModuloEditor; frame: React.RefObject<HTMLDivElement | null>; host: Host }) {
  const state = useEditorState(editor);
  const [top, setTop] = useState<number | null>(null);
  const style = activeStyle(state);
  const resized = useResize(frame);
  const { $from } = state.selection;
  const start = $from.depth ? $from.start() : null;

  useLayoutEffect(() => {
    if (start === null || !frame.current) return void setTop(null);
    const measure = () => {
      if (editor.view.isDestroyed || !frame.current || editor.view.state !== state) return;
      const line = emptyLine(editor.view)?.getBoundingClientRect() ?? editor.view.coordsAtPos(start);
      setTop((line.top + line.bottom) / 2 - frame.current.getBoundingClientRect().top);
    };
    measure();
    // The block that was left takes its estimated height until it has been drawn again, which moves everything below it.
    let next = requestAnimationFrame(() => (next = requestAnimationFrame(measure)));
    return () => cancelAnimationFrame(next);
  }, [editor, state, start, frame, resized]);

  // In a table, the bar for tables says what can be done.
  if (top === null || !style || style === 'caption' || isInTable(state)) return null;
  return (
    <div className={`margin-mark ${style === 'abstract' ? 'is-abstract' : ''}`} style={{ top }}>
      <Menu label={`${t('Style')}: ${t(STYLES[style])}`} button={t(STYLES[style])}>
        {(close) => <StyleItems editor={editor} state={state} host={host} close={close} />}
      </Menu>
    </div>
  );
}
