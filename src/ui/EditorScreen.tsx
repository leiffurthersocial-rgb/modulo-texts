import { Check } from './panels/Check';
import { Settings } from './panels/Settings';
import { Sources } from './panels/Sources';
import { Selection } from 'prosemirror-state';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type CSSProperties } from 'react';
import { flushSync } from 'react-dom';
import { ImageCache, importImage } from '../app/images';
import { sourceFile } from '../app/sourceFile';
import type { DocumentSession } from '../app/session';
import { Typesetter, usedAssets } from '../app/typesetter';
import { STYLES, activeStyle } from '../editor/commands';
import { ModuloEditor } from '../editor/editor';
import { emptyLine } from '../editor/emptyLine';
import { fillFigure, insertFigure } from '../editor/insert';
import { mathFieldKey } from '../editor/mathField';
import { downloadFile, shareFile } from '../export/deliver';
import { Preview } from '../preview/Preview';
import { documentTitle, serializeDocument } from '../schema/document';
import { fileName, writeDocumentFile } from '../storage/files';
import { preferences, usePreferences } from '../app/preferences';
import type { Store } from '../storage/store';
import { layoutFor, type Layout } from '../template/layout';
import { ACTIONS, isShortcut, keysOf, type Host, type Panel } from './actions';
import { Bar, StyleItems, runAction } from './Bar';
import { MathPanel } from './MathPanel';
import { DescribeDialog, ExportDialog, LinkDialog, Palette, Shortcuts, Versions } from './panels/Panels';
import { Menu } from './parts';
import { LeaveCode, SelectionBar } from './SelectionBar';
import { SuggestMenu } from './SuggestMenu';
import { useResize } from './useResize';

/** The same sizes the PDF uses, as CSS. The page on screen is built from nothing else. */
function pageStyle(layout: Layout, zoom: number): CSSProperties {
  const headings = Object.fromEntries(
    layout.headings.flatMap(({ size, above, below, italic }, i) => [
      [`--h${i + 1}-size`, size], [`--h${i + 1}-above`, above], [`--h${i + 1}-below`, below], [`--h${i + 1}-style`, italic ? 'italic' : 'normal'],
    ]),
  );
  return {
    '--unit': `${layout.fontSizePt * zoom}pt`,
    '--document-font': `"${layout.font}"`,
    '--line': layout.lineHeight,
    '--paper-width': `${layout.paper.widthMm * zoom}mm`,
    '--margin-x': `${layout.margin.xMm * zoom}mm`,
    '--margin-y': `${layout.margin.yMm * zoom}mm`,
    '--indent': `${layout.paragraph.indent}em`,
    '--paragraph-gap': layout.paragraph.gap,
    '--block-gap': layout.blockGap,
    '--front-align': layout.front.align,
    '--front-italic': layout.front.align === 'center' ? 'italic' : 'normal',
    '--title-size': layout.front.title.size,
    '--title-line': layout.front.title.lineHeight,
    '--subtitle-size': layout.front.subtitle.size,
    '--abstract-size': layout.front.abstract.size,
    '--abstract-inset': `${layout.front.abstract.inset}em`,
    '--front-gap': layout.front.gap,
    '--front-after': layout.front.after,
    '--caption-size': layout.captionSize,
    '--code-size': layout.codeSize,
    ...headings,
  } as CSSProperties;
}

/** On a touch device, files go through the share sheet, which also offers Files. */
async function deliver(file: File): Promise<void> {
  if (navigator.maxTouchPoints > 0) {
    const { status } = await shareFile(file);
    if (status === 'shared' || status === 'cancelled') return;
  }
  downloadFile(file);
}

interface Props {
  store: Store;
  session: DocumentSession;
  isNew: boolean;
  /** Something to say about the document when it opens. */
  notice: string | null;
  onLeave: () => void;
}

export function EditorScreen({ store, session, isNew, notice, onLeave }: Props) {
  const { save, writable, document: current } = useSyncExternalStore(session.subscribe, session.getState);
  const [editor, setEditor] = useState<ModuloEditor | null>(null);
  const [panel, setPanel] = useState<Panel | null>(null);
  const [previewOpen, setPreviewOpen] = useState(false);
  const { zoom, spelling } = usePreferences();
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
      onChange: (body) => session.setBody(body),
      onNotice: setMessage,
    });
    created.setEditable(canWrite);
    setEditor(created);
    if (isNew) created.focusStart();
    return () => {
      created.destroy();
      images.dispose();
      typesetter.stop();
    };
  }, [session, images, typesetter, addImages, isNew]);

  useEffect(() => editor?.setSettings(current.settings), [editor, current.settings]);
  useEffect(() => editor?.setBibliography(current.bibliography), [editor, current.bibliography]);
  useEffect(() => editor?.setEditable(writable), [editor, writable]);
  useEffect(() => editor?.setSpelling(spelling), [editor, spelling]);

  useEffect(() => {
    const hidden = () => document.visibilityState === 'hidden' && session.leaving();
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
  }, [session]);

  useEffect(() => {
    document.title = `${documentTitle(current.body) || 'Untitled'} – Modulo Texts`;
  }, [current.body]);

  const saveFile = useCallback(async () => {
    const { document: now } = session.getState();
    const assets = [...(await store.assets(usedAssets(now.body))).values()];
    const bytes = writeDocumentFile(serializeDocument(now), assets);
    await deliver(new File([bytes], fileName(documentTitle(now.body), 'modulo'), { type: 'application/octet-stream' }));
  }, [session, store]);

  const saveSource = useCallback(async (format: 'latex' | 'markdown') => {
    const { document: now } = session.getState();
    const file = await sourceFile(now, format, await store.assets(usedAssets(now.body)));
    await deliver(file.file);
    setMessage(file.notes.length ? file.notes.join(' ') : null);
  }, [session, store]);

  const host = useMemo<Host>(() => ({
    open: (next) => {
      if (next !== 'reference') return setPanel(next);
      editor?.run((state, dispatch) => {
        const { $from } = state.selection;
        if (!$from.parent.inlineContent) return false;
        const before = $from.parent.textBetween(0, $from.parentOffset, null, 'x').slice(-1);
        dispatch?.(state.tr.insertText(before && !/\s/.test(before) ? ' @' : '@'));
        return true;
      });
    },
    togglePreview: () => {
      setPreviewOpen((open) => !open);
      editor?.focus();
    },
    pickImage: () => {
      filling.current = false;
      picker.current?.click();
    },
    saveFile: () => void saveFile(),
    saveSource: (format) => void saveSource(format),
    toToolbar: () => {
      if (document.activeElement?.closest('.bar')) editor?.focus();
      else document.querySelector<HTMLElement>('.bar-tools button')?.focus();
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
        else setMessage('Only pictures can be dropped into a document.');
      }}
    >
      {editor && <LiveBar editor={editor} host={host} save={save} previewOpen={previewOpen} />}
      <div className="banners">
        {!writable && save.kind !== 'conflict' && (
          <div className="banner" role="alert">
            <p>{save.kind === 'failed' ? 'This document is now open in another window, but your last changes here could not be saved.' : 'This document is open in another window. You can read it here.'}</p>
            {save.kind === 'failed' && <button type="button" onClick={() => void saveFile()}>Save a copy as a file</button>}
            <button type="button" disabled={taking} onClick={() => void takeOver()}>{taking ? 'One moment…' : 'Edit here instead'}</button>
          </div>
        )}
        {save.kind === 'conflict' && (
          <div className="banner" role="alert">
            <p>This document was changed somewhere else, so your latest changes can’t be saved over it.</p>
            <button type="button" onClick={() => void copyElsewhere()}>Keep mine as a new document</button>
          </div>
        )}
        {writable && save.kind === 'failed' && (
          <div className="banner" role="alert">
            <p>Your changes can’t be saved on this device right now: {save.message} Saving is tried again every few seconds.</p>
            <button type="button" onClick={() => void saveFile()}>Save a copy as a file</button>
          </div>
        )}
        {message && (
          <div className="banner is-calm" role="status">
            <p>{message}</p>
            <button type="button" onClick={() => setMessage(null)}>OK</button>
          </div>
        )}
      </div>
      <main className="desk">
        <div className="sheet-frame" ref={frame} style={pageStyle(layout, zoom)}>
          <div className="sheet" ref={place} data-template={current.settings.template} onClick={(event) => event.target === place.current && editor?.continueBelow(event.clientY)} />
          {editor && writable && <OnPage editor={editor} frame={frame} host={host} session={session} />}
        </div>
      </main>
      {previewOpen && <Preview document={current} typesetter={typesetter} onClose={host.togglePreview} />}

      <input ref={picker} type="file" accept="image/*" multiple hidden aria-label="Choose images" onChange={(event) => {
        const files = [...(event.target.files ?? [])];
        event.target.value = '';
        if (editor) void addImages(editor, files, null, filling.current);
      }} />

      {editor && panel === 'palette' && <Palette editor={editor} onClose={closePanel} onRun={(action) => { closePanel(); runAction(action, editor, host); }} />}
      {panel === 'shortcuts' && <Shortcuts onClose={closePanel} />}
      {(panel === 'settings' || panel === 'tutorials') && <Settings key={panel} start={panel === 'tutorials' ? 'tutorials' : 'look'} className={beside} settings={current.settings} writable={writable} onChange={(settings) => session.setSettings(settings)} onClose={closePanel} />}
      {editor && panel === 'check' && <Check document={current} editor={editor} className={beside} onClose={closePanel} />}
      {editor && panel === 'versions' && <Versions store={store} session={session} editor={editor} onClose={closePanel} />}
      {editor && panel === 'describe' && <DescribeDialog editor={editor} onClose={closePanel} />}
      {editor && panel === 'sources' && <Sources editor={editor} session={session} onClose={closePanel} />}
      {editor && panel === 'link' && <LinkDialog editor={editor} onClose={closePanel} />}
      {panel === 'export' && <ExportDialog session={session} typesetter={typesetter} onClose={closePanel} onCheck={() => setPanel('check')} />}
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
    if (start === null || !frame.current) return setTop(null);
    const line = emptyLine(editor.view)?.getBoundingClientRect() ?? editor.view.coordsAtPos(start);
    setTop((line.top + line.bottom) / 2 - frame.current.getBoundingClientRect().top);
  }, [editor, state, start, frame, resized]);

  if (top === null || !style || style === 'caption') return null;
  return (
    <div className="margin-mark" style={{ top }}>
      <Menu label={`Style: ${STYLES[style]}`} button={STYLES[style]}>
        {(close) => <StyleItems editor={editor} state={state} host={host} close={close} />}
      </Menu>
    </div>
  );
}
