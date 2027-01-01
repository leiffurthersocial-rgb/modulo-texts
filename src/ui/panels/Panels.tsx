import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import type { DocumentSession } from '../../app/session';
import type { PdfResult, Typesetter } from '../../app/typesetter';
import type { ModuloEditor } from '../../editor/editor';
import { currentFigure, linkRange, setDescription, setLink, toAddress } from '../../editor/insert';
import { downloadFile, shareFile } from '../../export/deliver';
import { documentTitle, parseDocument } from '../../schema/document';
import {
  FONTS, FONT_SIZES, LANGUAGES, LINE_SPACINGS, MARGINS, PAPERS, TEMPLATES, TEMPLATE_SETTINGS, type DocumentSettings,
} from '../../schema/settings';
import { fileName } from '../../storage/files';
import type { Store, Version } from '../../storage/store';
import { ACTIONS, keysOf, searchActions, showKeys, usable, type Action } from '../actions';
import { Dialog, Picker } from '../parts';

const isTouch = () => navigator.maxTouchPoints > 0;

export function Palette({ editor, onClose, onRun }: { editor: ModuloEditor; onClose: () => void; onRun: (action: Action) => void }) {
  const [query, setQuery] = useState('');
  const available = useMemo(() => usable(ACTIONS, editor.writing.state).filter((action) => action.id !== 'palette'), [editor]);
  return (
    <Dialog title="Find an action" className="palette" onClose={onClose}>
      <Picker
        items={searchActions(available, query)}
        placeholder="Type what you want to do"
        empty="Nothing found. Try another word."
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

const TYPED: [string, string][] = [
  ['# and a space', 'Heading 1, with ## and ### for the smaller ones'],
  ['- and a space', 'Bulleted list'],
  ['1. and a space', 'Numbered list'],
  ['> and a space', 'Quote'],
  ['``` and a space', 'Code block'],
  ['**bold**  *italic*  `code`', 'Formatting'],
  ['$x^2$', 'Formula in the text'],
  ['$$ and a space', 'Equation'],
  ['/', 'Insert menu'],
  ['@', 'Refer to an equation, figure, table or section, or cite a source'],
];

export function Shortcuts({ onClose }: { onClose: () => void }) {
  const groups = (['Style', 'Format', 'Insert', 'Document'] as const).map((group) => ({
    group, actions: ACTIONS.filter((action) => action.group === group && action.keys),
  }));
  return (
    <Dialog title="Keyboard shortcuts" className="wide" onClose={onClose}>
      <div className="shortcut-columns">
        {groups.map(({ group, actions }) => (
          <section key={group}>
            <h3>{group}</h3>
            <dl>
              {actions.map((action) => (
                <div key={action.id}>
                  <dt>{action.name}</dt>
                  <dd>{keysOf(action).map((keys, i) => <Fragment key={keys}>{i > 0 && ' or '}<kbd>{showKeys(keys)}</kbd></Fragment>)}</dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
        <section>
          <h3>While typing</h3>
          <dl>
            {TYPED.map(([keys, name]) => (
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

function Choice<T extends string | number>({ label, value, options, onChange }: { label: string; value: T; options: [T, string][]; onChange: (value: T) => void }) {
  return (
    <label className="field">
      <span>{label}</span>
      <select value={value} onChange={(event) => onChange(options.find(([option]) => String(option) === event.target.value)![0])}>
        {options.map(([option, name]) => (
          <option key={option} value={option}>{name}</option>
        ))}
      </select>
    </label>
  );
}

const named = <K extends string>(record: Record<K, { name: string } | string>) =>
  (Object.entries(record) as [K, { name: string } | string][]).map(([key, value]): [K, string] => [key, typeof value === 'string' ? value : value.name]);

export function Settings({ settings, zoom, onChange, onZoom, onClose }: {
  settings: DocumentSettings;
  zoom: number;
  onChange: (settings: DocumentSettings) => void;
  onZoom: (zoom: number) => void;
  onClose: () => void;
}) {
  const set = (change: Partial<DocumentSettings>) => onChange({ ...settings, ...change });
  const withCurrent = (values: readonly number[], current: number) => [...new Set([...values, current])].sort((a, b) => a - b);
  return (
    <Dialog title="Document settings" className="side" onClose={onClose}>
      <fieldset className="templates">
        <legend>Template</legend>
        {named(TEMPLATES).map(([key, name]) => (
          <label key={key}>
            <input type="radio" name="template" checked={settings.template === key} onChange={() => set({ template: key, ...TEMPLATE_SETTINGS[key] })} />
            <span className={`template-sample template-${key}`} aria-hidden>
              <b>Title</b>
              <i /><i /><i />
            </span>
            {name}
          </label>
        ))}
      </fieldset>
      <Choice label="Font" value={settings.font} options={named(FONTS)} onChange={(font) => set({ font })} />
      <Choice label="Text size" value={settings.fontSize} options={withCurrent(FONT_SIZES, settings.fontSize).map((n) => [n, `${n} pt`])} onChange={(fontSize) => set({ fontSize })} />
      <Choice label="Line spacing" value={settings.lineSpacing} options={withCurrent(LINE_SPACINGS, settings.lineSpacing).map((n) => [n, String(n)])} onChange={(lineSpacing) => set({ lineSpacing })} />
      <Choice label="Margins" value={settings.margins} options={named(MARGINS)} onChange={(margins) => set({ margins })} />
      <Choice label="Paper" value={settings.paper} options={named(PAPERS)} onChange={(paper) => set({ paper })} />
      <Choice label="Language" value={settings.language} options={named(LANGUAGES)} onChange={(language) => set({ language })} />
      {([['numberHeadings', 'Number the headings'], ['runningHeader', 'Title at the top of each page'], ['pageNumbers', 'Page numbers']] as const).map(([key, name]) => (
        <label className="check" key={key}>
          <input type="checkbox" checked={settings[key]} onChange={(event) => set({ [key]: event.target.checked })} />
          {name}
        </label>
      ))}
      <hr />
      <Choice label="Size on screen" value={zoom} options={[0.9, 1, 1.1, 1.2, 1.35, 1.5, 1.75].map((n) => [n, `${Math.round(n * 100)}%`])} onChange={onZoom} />
      <p className="hint">Only changes how large the page looks here, not the PDF.</p>
    </Dialog>
  );
}

const when = (time: number) => new Date(time).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });

export function Versions({ store, session, editor, onClose }: { store: Store; session: DocumentSession; editor: ModuloEditor; onClose: () => void }) {
  const [versions, setVersions] = useState<Omit<Version, 'saved'>[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    store.versions(session.id).then(setVersions, (reason: unknown) => setError(String(reason)));
  }, [store, session]);
  const restore = async (key: number) => {
    try {
      const version = await store.loadVersion(key);
      if (!version) throw new Error('This version is no longer stored.');
      const { body, settings, bibliography } = parseDocument(version.saved);
      await session.keepVersion();
      editor.replaceBody(body);
      session.setSettings(settings);
      session.setBibliography(bibliography);
      onClose();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    }
  };
  return (
    <Dialog title="Earlier versions" className="side" onClose={onClose}>
      <p className="hint">A version is kept about every ten minutes while you write. Before you restore one, the current text is kept as a version too.</p>
      {error && <p className="notice is-error">{error}</p>}
      {versions?.length === 0 && <p>No earlier versions yet.</p>}
      <ul className="versions">
        {versions?.map(({ key, at, words }) => (
          <li key={key}>
            <span>{when(at)}<small>{words} words</small></span>
            <button type="button" disabled={!session.getState().writable} onClick={() => void restore(key)}>Restore</button>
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
    <Dialog title="Describe the picture" onClose={onClose}>
      <form onSubmit={(event) => { event.preventDefault(); onClose(); editor.run(setDescription(text)); }}>
        <p className="hint">Read out to people who can’t see the picture, here and in the PDF. Without it, they hear the caption.</p>
        <label className="field stacked"><span>Description</span><input type="text" value={text} onChange={(event) => setText(event.target.value)} /></label>
        <div className="dialog-actions"><button type="submit" className="primary">Save</button></div>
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
      <Dialog title="Link" onClose={onClose}>
        <p>Select the words that should become a link first.</p>
      </Dialog>
    );
  }
  const apply = (value: string) => {
    onClose();
    editor.run(setLink(value));
  };
  return (
    <Dialog title="Link" onClose={onClose}>
      <form onSubmit={(event) => { event.preventDefault(); if (!wrong) apply(address); }}>
        <label className="field stacked">
          <span>Address</span>
          <input type="text" inputMode="url" autoFocus autoComplete="off" autoCorrect="off" autoCapitalize="off" spellCheck={false} placeholder="example.org" value={address} onChange={(event) => setAddress(event.target.value)} aria-invalid={wrong} />
        </label>
        {wrong && <p className="notice is-error">This isn’t a web or email address.</p>}
        <div className="dialog-actions">
          {range.href && <button type="button" onClick={() => apply('')}>Remove link</button>}
          <button type="submit" className="primary" disabled={wrong || !address.trim()}>Set link</button>
        </div>
      </form>
    </Dialog>
  );
}

/** The PDF is made first, because Safari only opens the share sheet straight after a tap. */
export function ExportDialog({ session, typesetter, onClose }: { session: DocumentSession; typesetter: Typesetter; onClose: () => void }) {
  const [result, setResult] = useState<PdfResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const document = useRef(session.getState().document).current;
  const name = fileName(documentTitle(document.body), 'pdf');

  useEffect(() => {
    let stale = false;
    const make = async () => {
      // The preview may ask for a newer PDF at the same moment and replace this request. Then ask again.
      for (let attempt = 0; attempt < 5 && !stale; attempt++) {
        const made = await typesetter.make(document);
        if (made) return made;
      }
      throw new Error('The PDF could not be made. Close this and try again.');
    };
    make().then((made) => !stale && setResult(made), (reason: unknown) => !stale && setError(reason instanceof Error ? reason.message : String(reason)));
    return () => void (stale = true);
  }, [document, typesetter]);

  const file = useMemo(() => result && new File([result.pdf], name, { type: 'application/pdf' }), [result, name]);
  const canShare = file !== null && !!navigator.canShare?.({ files: [file] });
  const share = async () => {
    const outcome = await shareFile(file!);
    if (outcome.status === 'shared') onClose();
    else if (outcome.status === 'failed') setMessage(`Sharing didn’t work (${outcome.reason}). Try Download instead.`);
  };
  const shareFirst = canShare && isTouch();
  return (
    <Dialog title="Export PDF" onClose={onClose}>
      {error ? (
        <p className="notice is-error">{error}</p>
      ) : (
        <p data-testid="export-status">{file ? <><strong>{name}</strong> is ready ({Math.max(1, Math.round(file.size / 1024))} KB).</> : 'Typesetting the document. The first time takes a few seconds.'}</p>
      )}
      {result && result.notes.length > 0 && (
        <ul className="notice">{result.notes.map((note) => <li key={note}>{note}</li>)}</ul>
      )}
      {message && <p className="notice is-error">{message}</p>}
      <div className="dialog-actions">
        {canShare && <button type="button" className={shareFirst ? 'primary' : ''} onClick={() => void share()}>Share</button>}
        <button type="button" className={shareFirst ? '' : 'primary'} disabled={!file} onClick={() => { downloadFile(file!); onClose(); }}>Download</button>
      </div>
    </Dialog>
  );
}
