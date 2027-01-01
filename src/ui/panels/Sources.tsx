import { useRef, useState, useSyncExternalStore } from 'react';
import type { DocumentSession } from '../../app/session';
import { sourcesOf } from '../../citations/citations';
import { entryFrom, type HandSource, type SourceKind } from '../../citations/byHand';
import { addSources, findDois, lookUpDoi } from '../../citations/doi';
import type { ModuloEditor } from '../../editor/editor';
import { insertCitation } from '../../editor/insert';
import { CITATION_STYLES, type DocumentSettings } from '../../schema/settings';
import { Segments } from '../controls';
import { Dialog } from '../parts';
import { findSources } from '../SuggestMenu';

const KINDS: readonly (readonly [SourceKind, string, string])[] = [['article', 'Article', 'Journal'], ['book', 'Book', 'Publisher'], ['website', 'Website', 'Address']];
const EMPTY: HandSource = { kind: 'book', authors: '', title: '', year: '', where: '', volume: '', pages: '' };

/** For sources without a DOI. */
function ByHand({ title, onAdd }: { title: string; onAdd: (entry: string) => void }) {
  const [source, setSource] = useState({ ...EMPTY, title });
  const field = (name: keyof HandSource, label: string, placeholder = '') => (
    <label className="field stacked"><span>{label}</span><input type="text" autoComplete="off" placeholder={placeholder} value={source[name]} onChange={(event) => setSource({ ...source, [name]: event.target.value })} /></label>
  );
  return (
    <form className="by-hand" onSubmit={(event) => {
      event.preventDefault();
      onAdd(entryFrom(source.kind === 'article' ? source : { ...source, volume: '', pages: '' }));
      setSource({ ...EMPTY, kind: source.kind });
    }}>
      <Segments label="Kind" value={source.kind} options={KINDS.map(([kind, name]) => [kind, name])} onChange={(kind) => setSource({ ...source, kind })} />
      {field('authors', 'Authors', 'Jane Orr, Max Muster')}
      {field('title', 'Title')}
      <div className="by-hand-row">
        {field('where', KINDS.find(([kind]) => kind === source.kind)![2], source.kind === 'website' ? 'https://' : '')}
        {source.kind === 'article' && field('volume', 'Volume')}
        {source.kind === 'article' && field('pages', 'Pages', '12–19')}
        {field('year', 'Year', '2024')}
      </div>
      <div className="dialog-actions"><button type="submit" className="primary" disabled={!source.title.trim()}>Add this source</button></div>
    </form>
  );
}

/** The document's sources, kept as BibTeX, and a list to cite them from. */
export function Sources({ editor, session, wantedTitle = null, onClose }: { editor: ModuloEditor; session: DocumentSession; /** What was typed behind the @ sign and isn't there yet. */ wantedTitle?: string | null; onClose: () => void }) {
  const { document: current, writable } = useSyncExternalStore(session.subscribe, session.getState);
  const { bibliography, settings } = current;
  const [error, setError] = useState<string | null>(null);
  const picker = useRef<HTMLInputElement>(null);
  const [wanted, setWanted] = useState('');
  const [added, setAdded] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const { problems } = sourcesOf(bibliography);
  const found = findSources(bibliography, '', settings.language);

  const addFiles = async (files: File[]) => {
    try {
      const texts = await Promise.all(files.map((file) => file.text()));
      session.setBibliography([session.getState().document.bibliography.trim(), ...texts.map((text) => text.trim())].filter(Boolean).join('\n\n'));
    } catch {
      setError('This file can’t be read.');
    }
  };
  const addDois = async () => {
    const dois = findDois(wanted);
    setError(null);
    setAdded(null);
    if (!dois.length) return setError('There is no DOI in this. It starts with “10.” and is on the first page of most articles.');
    setBusy(true);
    const names: string[] = [];
    const failed: string[] = [];
    for (const doi of dois) {
      try {
        const entry = await lookUpDoi(doi);
        // The sources may have changed in the meantime.
        const result = addSources(session.getState().document.bibliography, entry);
        session.setBibliography(result.bibliography);
        names.push(...findSources(result.bibliography, '', settings.language).filter(({ key }) => result.keys.includes(key)).map(({ name }) => name));
      } catch (reason) {
        failed.push(reason instanceof Error ? reason.message : String(reason));
      }
    }
    setBusy(false);
    if (names.length) setAdded(`Added: ${names.join('; ')}.`);
    if (failed.length) setError([...new Set(failed)].join(' '));
    else setWanted('');
  };
  const cite = (key: string) => {
    if (editor.run(insertCitation(key))) onClose();
    else setError('A citation can’t stand at the cursor’s place. Put the cursor into the text first.');
  };

  return (
    <Dialog title="Sources and citations" className="wide sources" onClose={onClose}>
      <form className="doi" onSubmit={(event) => {
        event.preventDefault();
        void addDois();
      }}>
        <label className="field stacked">
          <span>Add an article by its DOI</span>
          <input type="text" inputMode="url" autoComplete="off" autoCorrect="off" autoCapitalize="off" spellCheck={false} placeholder="10.1038/nature14539, or an address that contains it" value={wanted} disabled={!writable} onChange={(event) => setWanted(event.target.value)} />
        </label>
        <button type="submit" className="primary" disabled={!writable || busy || !wanted.trim()}>{busy ? 'Looking it up' : 'Add'}</button>
      </form>
      <details open={wantedTitle !== null || undefined}>
        <summary>No DOI? Type it in yourself</summary>
        <ByHand title={wantedTitle ?? ''} onAdd={(entry) => {
          const result = addSources(session.getState().document.bibliography, entry);
          session.setBibliography(result.bibliography);
          setError(null);
          setAdded(`Added: ${findSources(result.bibliography, '', settings.language).filter(({ key }) => result.keys.includes(key)).map(({ name, title }) => name || title).join('; ')}.`);
        }} />
      </details>
      <div role="status">{added && <p className="notice">{added}</p>}</div>
      {error && <p className="notice is-error" role="alert">{error}</p>}
      {found.length > 0 ? (
        <>
          <p className="hint">Choose a source to cite it at the cursor. While writing, type @ and a name.</p>
          <ul className="source-list">
            {found.map(({ key, name, title }) => (
              <li key={key}><button type="button" disabled={!writable} onClick={() => cite(key)}><b>{name}</b> <span>{title}</span></button></li>
            ))}
          </ul>
        </>
      ) : <p>You can also paste BibTeX here, or add a .bib file. Google Scholar, Zotero and most journals offer it under “Cite” or “Export”.</p>}
      <label htmlFor="bibtex">BibTeX</label>
      <textarea id="bibtex" rows={9} spellCheck={false} autoCapitalize="off" autoCorrect="off" readOnly={!writable} value={bibliography} onChange={(event) => session.setBibliography(event.target.value)} />
      <div role="status">{problems.map((problem) => <p key={problem} className="notice is-error">{problem}</p>)}</div>
      <div className="dialog-actions">
        <label className="field">
          <span>Style</span>
          <select value={settings.citationStyle} disabled={!writable} onChange={(event) => editor.changeSettings({ ...settings, citationStyle: event.target.value as DocumentSettings['citationStyle'] })}>
            {Object.entries(CITATION_STYLES).map(([key, name]) => <option key={key} value={key}>{name}</option>)}
          </select>
        </label>
        <button type="button" disabled={!writable} onClick={() => picker.current?.click()}>Add a .bib file</button>
      </div>
      {/* No "accept": on an iPad it would grey out .bib files. */}
      <input ref={picker} type="file" multiple hidden aria-label="Choose .bib files" onChange={(event) => {
        void addFiles([...(event.target.files ?? [])]);
        event.target.value = '';
      }} />
    </Dialog>
  );
}
