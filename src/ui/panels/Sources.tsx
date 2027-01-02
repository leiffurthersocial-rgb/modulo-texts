import { Trash2 } from 'lucide-react';
import { useRef, useState, useSyncExternalStore } from 'react';
import type { DocumentSession } from '../../app/session';
import { sourcesOf } from '../../citations/citations';
import { entryFrom, type HandSource, type SourceKind } from '../../citations/byHand';
import { addSources, findDois, lookUpDoi, removeSource, withSources } from '../../citations/doi';
import type { ModuloEditor } from '../../editor/editor';
import { insertCitation } from '../../editor/insert';
import { CITATION_STYLES, type DocumentSettings } from '../../schema/settings';
import { Segments } from '../controls';
import { BarButton, Dialog } from '../parts';
import { findSources } from '../SuggestMenu';
import { t } from '../../i18n';

const KINDS: readonly (readonly [SourceKind, string, string])[] = [['article', 'Article', 'Journal'], ['book', 'Book', 'Publisher'], ['website', 'Website', 'Address']];
const EMPTY: HandSource = { kind: 'book', authors: '', title: '', year: '', where: '', volume: '', pages: '' };

/** For sources without a DOI. */
function ByHand({ title, onAdd }: { title: string; onAdd: (entry: string) => void }) {
  const [source, setSource] = useState({ ...EMPTY, title });
  const field = (name: keyof HandSource, label: string, placeholder = '') => (
    <label className="field stacked"><span>{t(label)}</span><input type="text" autoComplete="off" placeholder={placeholder} value={source[name]} onChange={(event) => setSource({ ...source, [name]: event.target.value })} /></label>
  );
  return (
    <form className="by-hand" onSubmit={(event) => {
      event.preventDefault();
      onAdd(entryFrom(source.kind === 'article' ? source : { ...source, volume: '', pages: '' }));
      setSource({ ...EMPTY, kind: source.kind });
    }}>
      <Segments label={t('Kind')} value={source.kind} options={KINDS.map(([kind, name]) => [kind, t(name)])} onChange={(kind) => setSource({ ...source, kind })} />
      {field('authors', 'Authors', t('Jane Orr, Max Muster'))}
      {field('title', 'Title')}
      <div className="by-hand-row">
        {field('where', KINDS.find(([kind]) => kind === source.kind)![2], source.kind === 'website' ? 'https://' : '')}
        {source.kind === 'article' && field('volume', 'Volume')}
        {source.kind === 'article' && field('pages', 'Pages', '12–19')}
        {field('year', 'Year', '2024')}
      </div>
      <div className="dialog-actions"><button type="submit" className="primary" disabled={!source.title.trim()}>{t('Add this source')}</button></div>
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
      setError(t('This file can’t be read.'));
    }
  };
  /** Takes BibTeX as it comes from a website. False if it isn't any. */
  const addBibtex = (text: string): boolean => {
    if (!/@\w+\s*[{(]/.test(text)) return false;
    const before = new Set(found.map(({ key }) => key));
    const next = withSources(session.getState().document.bibliography, text);
    const names = findSources(next, '', settings.language).filter(({ key }) => !before.has(key)).map(({ name, title }) => name || title);
    session.setBibliography(next);
    setError(null);
    setAdded(names.length ? t('Added: {names}.', { names: names.join('; ') }) : t('These sources were already there.'));
    setWanted('');
    return true;
  };
  const addDois = async () => {
    if (addBibtex(wanted)) return;
    const dois = findDois(wanted);
    setError(null);
    setAdded(null);
    if (!dois.length) return setError(t('There is no DOI in this. It starts with “10.” and is on the first page of most articles.'));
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
    if (names.length) setAdded(t('Added: {names}.', { names: names.join('; ') }));
    if (failed.length) setError([...new Set(failed)].join(' '));
    else setWanted('');
  };
  const cite = (key: string) => {
    if (editor.run(insertCitation(key))) onClose();
    else setError(t('A citation can’t stand at the cursor’s place. Put the cursor into the text first.'));
  };

  return (
    <Dialog title={t('Sources and citations')} className="wide sources" onClose={onClose}>
      <form className="doi" onSubmit={(event) => {
        event.preventDefault();
        void addDois();
      }}>
        <label className="field stacked">
          <span>{t('Add by DOI, or paste BibTeX')}</span>
          <input type="text" inputMode="url" autoComplete="off" autoCorrect="off" autoCapitalize="off" spellCheck={false} placeholder={t('10.1038/nature14539, or an address that contains it')} value={wanted} disabled={!writable} onChange={(event) => setWanted(event.target.value)}
            // A field of one line would throw the line breaks away, and with them the spaces between words.
            onPaste={(event) => addBibtex(event.clipboardData.getData('text/plain')) && event.preventDefault()} />
        </label>
        <button type="submit" className="primary" disabled={!writable || busy || !wanted.trim()}>{busy ? t('Looking it up') : t('Add')}</button>
      </form>
      <details open={wantedTitle !== null || undefined}>
        <summary>{t('No DOI? Type it in yourself')}</summary>
        <ByHand title={wantedTitle ?? ''} onAdd={(entry) => {
          const result = addSources(session.getState().document.bibliography, entry);
          session.setBibliography(result.bibliography);
          setError(null);
          setAdded(t('Added: {names}.', { names: findSources(result.bibliography, '', settings.language).filter(({ key }) => result.keys.includes(key)).map(({ name, title }) => name || title).join('; ') }));
        }} />
      </details>
      <div role="status">{added && <p className="notice">{added}</p>}</div>
      {error && <p className="notice is-error" role="alert">{error}</p>}
      {found.length > 0 ? (
        <>
          <p className="hint">{t('Choose a source to cite it at the cursor. While writing, type @ and a name.')}</p>
          <ul className="source-list">
            {found.map(({ key, name, title }) => (
              <li key={key}><button type="button" disabled={!writable} onClick={() => cite(key)}><b>{name}</b> <span>{title}</span></button>
                <BarButton label={t('Remove {name} from the sources', { name: name || title })} disabled={!writable} onPress={() => {
                  session.setBibliography(removeSource(session.getState().document.bibliography, key));
                  setAdded(null);
                }}><Trash2 aria-hidden size={18} /></BarButton></li>
            ))}
          </ul>
        </>
      ) : <p>{t('You can also add a .bib file. Google Scholar, Zotero and most journals offer BibTeX under “Cite” or “Export”.')}</p>}
      <details open={problems.length > 0 || undefined}>
      <summary>{t('Edit everything as BibTeX')}</summary>
      <textarea aria-label="BibTeX" id="bibtex" rows={9} spellCheck={false} autoCapitalize="off" autoCorrect="off" readOnly={!writable} value={bibliography} onChange={(event) => session.setBibliography(event.target.value)} />
      </details>
      <div role="status">{problems.map((problem) => <p key={problem} className="notice is-error">{problem}</p>)}</div>
      <div className="dialog-actions">
        <label className="field">
          <span>{t('Citation style')}</span>
          <select value={settings.citationStyle} disabled={!writable} onChange={(event) => editor.changeSettings({ ...settings, citationStyle: event.target.value as DocumentSettings['citationStyle'] })}>
            {Object.entries(CITATION_STYLES).map(([key, name]) => <option key={key} value={key}>{t(name)}</option>)}
          </select>
        </label>
        <button type="button" disabled={!writable} onClick={() => picker.current?.click()}>{t('Add a .bib file')}</button>
      </div>
      {/* No "accept": on an iPad it would grey out .bib files. */}
      <input ref={picker} type="file" multiple hidden aria-label={t('Choose .bib files')} onChange={(event) => {
        void addFiles([...(event.target.files ?? [])]);
        event.target.value = '';
      }} />
    </Dialog>
  );
}
