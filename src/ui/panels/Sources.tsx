import { useRef, useState, useSyncExternalStore } from 'react';
import type { DocumentSession } from '../../app/session';
import { sourcesOf } from '../../citations/citations';
import type { ModuloEditor } from '../../editor/editor';
import { insertCitation } from '../../editor/insert';
import { CITATION_STYLES, type DocumentSettings } from '../../schema/settings';
import { Dialog } from '../parts';
import { findSources } from '../SuggestMenu';

/** The document's sources, kept as BibTeX, and a list to cite them from. */
export function Sources({ editor, session, onClose }: { editor: ModuloEditor; session: DocumentSession; onClose: () => void }) {
  const { document: current, writable } = useSyncExternalStore(session.subscribe, session.getState);
  const { bibliography, settings } = current;
  const [error, setError] = useState<string | null>(null);
  const picker = useRef<HTMLInputElement>(null);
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
  const cite = (key: string) => {
    if (editor.run(insertCitation(key))) onClose();
    else setError('A citation can’t stand at the cursor’s place. Put the cursor into the text first.');
  };

  return (
    <Dialog title="Sources and citations" className="wide sources" onClose={onClose}>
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
      ) : <p>Paste BibTeX here, or add a .bib file. Google Scholar, Zotero and most journals offer it under “Cite” or “Export”.</p>}
      <label htmlFor="bibtex">BibTeX</label>
      <textarea id="bibtex" rows={9} spellCheck={false} autoCapitalize="off" autoCorrect="off" readOnly={!writable} value={bibliography} onChange={(event) => session.setBibliography(event.target.value)} />
      <div role="status">{problems.map((problem) => <p key={problem} className="notice is-error">{problem}</p>)}</div>
      <div className="dialog-actions">
        <label className="field">
          <span>Style</span>
          <select value={settings.citationStyle} disabled={!writable} onChange={(event) => session.setSettings({ ...settings, citationStyle: event.target.value as DocumentSettings['citationStyle'] })}>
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
