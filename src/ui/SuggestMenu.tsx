import { plainLatex } from '../citations/bibtex';
import { sourcesOf } from '../citations/citations';
import { shortNames, yearOf } from '../citations/format';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { EditorState } from 'prosemirror-state';
import type { ModuloEditor } from '../editor/editor';
import { insertCitation, insertReference } from '../editor/insert';
import { numberingOf } from '../editor/plugins/numbers';
import { cancelSuggestion, replaceSuggestion, suggestKey, type Suggestion } from '../editor/plugins/suggest';
import { renderMath } from '../math/render';
import { referenceText, type Label } from '../numbering/numbering';
import type { Language } from '../numbering/terms';
import { ACTIONS, searchActions, usable, type Host } from './actions';
import { t } from '../i18n';

/** What can be inserted comes first. Styles are usually typed or picked elsewhere. */
const SLASH_ACTIONS = (['Insert', 'Style'] as const).flatMap((group) => ACTIONS.filter((action) => action.slash && action.group === group));

interface Entry {
  key: string;
  name: string;
  detail?: React.ReactNode;
  run: () => void;
}

/** Everything in the document that can be referred to and fits a search. */
export function referenceTargets(state: EditorState, query: string, language: Language): { label: Label; text: string }[] {
  const wanted = query.toLowerCase().split(/\s+/).filter(Boolean);
  return numberingOf(state).ordered.flatMap((label) => {
    const text = label.id ? referenceText(label, 'full', language) : null;
    if (!text) return [];
    const all = `${text} ${label.kind} ${label.text}`.toLowerCase();
    return wanted.every((word) => all.includes(word)) ? [{ label, text }] : [];
  });
}

/** The document's sources that fit a search. */
export function findSources(bibliography: string, query: string, language: Language): { key: string; name: string; title: string }[] {
  const wanted = query.toLowerCase().split(/\s+/).filter(Boolean);
  return [...sourcesOf(bibliography).entries.values()].flatMap((entry) => {
    const name = `${shortNames(entry, language)}${yearOf(entry) ? `, ${yearOf(entry)}` : ''}`;
    const title = plainLatex(entry.fields.title ?? '');
    const all = `${name} ${title} ${entry.key} ${plainLatex(entry.fields.author ?? '')}`.toLowerCase();
    return wanted.every((word) => all.includes(word)) ? [{ key: entry.key, name, title }] : [];
  });
}

const preview = ({ parts }: Label): React.ReactNode =>
  parts.map(({ text, math }, i) => {
    const { html, error } = math ? renderMath(text, false) : { html: '', error: '' };
    return error === null ? <span key={i} dangerouslySetInnerHTML={{ __html: html }} /> : text;
  });

export function SuggestMenu({ editor, state, host, language, bibliography }: { editor: ModuloEditor; state: EditorState; host: Host; language: Language; bibliography: string }) {
  const active = suggestKey.getState(editor.writing.state)!.active;
  return active ? <List key={active.from} active={active} editor={editor} state={state} host={host} language={language} bibliography={bibliography} /> : null;
}

function List({ active, editor, state, host, language, bibliography }: { active: Suggestion; editor: ModuloEditor; state: EditorState; host: Host; language: Language; bibliography: string }) {
  const [at, setAt] = useState<number | null>(null);
  const [place, setPlace] = useState({ left: 0, top: 0 });
  const list = useRef<HTMLDivElement>(null);
  const { trigger, query, from } = active;
  const view = editor.writing;
  // "200 /h" is more likely a unit than the start of an action. Then Return only takes what was clearly asked for.
  const inText = trigger === '/' && from > view.state.doc.resolve(from).start();
  const unsure = inText && query.length < 2;

  const entries = useMemo<Entry[]>(() => {
    if (trigger === '@') {
      const fitting = [...referenceTargets(state, query, language).map(({ label, text }): Entry => ({
        key: label.id, name: text, detail: preview(label), run: () => editor.run(replaceSuggestion(insertReference(label.id))),
      })), ...findSources(bibliography, query, language).map(({ key, name, title }) => ({
        key: `source ${key}`, name, detail: title, run: () => editor.run(replaceSuggestion(insertCitation(key))),
      }))];
      // Something like "@ada" may just as well be meant as text. So this has to be chosen on purpose.
      if (fitting.length || query.length < 3) return fitting;
      return [{ key: 'add', name: t('Add “{name}” as a source', { name: query }), run: () => {
        editor.run(replaceSuggestion((s, dispatch) => (dispatch?.(s.tr), true)));
        host.open('sources', query);
      } }];
    }
    // What applies is judged without the typed "/…", which is removed first.
    const local = view.state;
    const actions = usable(SLASH_ACTIONS, local.apply(local.tr.delete(from, active.to))).filter((action) => !inText || action.group !== 'Style');
    // "either /or" is not a search for "Formula".
    const begins = (action: (typeof actions)[number]) => !inText || ` ${action.name} ${action.words ?? ''}`.toLowerCase().includes(` ${query.toLowerCase().trim()}`);
    return searchActions(actions, query).filter(begins).map((action) => ({
      key: action.id,
      name: action.name,
      run: () => {
        if (action.command) editor.run(replaceSuggestion(action.command));
        else {
          editor.run(replaceSuggestion((s, dispatch) => (dispatch?.(s.tr), true)));
          action.host!(host);
        }
      },
    }));
  }, [trigger, query, from, active.to, state, view, inText, editor, host, language, bibliography]);
  const current = at === null && (unsure || entries[0]?.key === 'add') ? -1 : Math.min(at ?? 0, Math.max(0, entries.length - 1));

  useEffect(() => setAt(null), [query]);
  const [moved, setMoved] = useState(0);
  useEffect(() => {
    const scrolled = (event: Event) => event.target !== list.current && setMoved((n) => n + 1);
    const outside = (event: PointerEvent) => {
      if (!list.current?.contains(event.target as Node)) cancelSuggestion(view.state, view.dispatch);
    };
    document.addEventListener('scroll', scrolled, true);
    document.addEventListener('pointerdown', outside, true);
    return () => {
      document.removeEventListener('scroll', scrolled, true);
      document.removeEventListener('pointerdown', outside, true);
    };
  }, [view]);
  useLayoutEffect(() => {
    const box = view.coordsAtPos(from);
    const { offsetHeight: height, offsetWidth: width } = list.current!;
    const room = (window.visualViewport?.height ?? window.innerHeight) - box.bottom;
    setPlace({
      left: Math.max(8, Math.min(box.left, window.innerWidth - width - 8)),
      top: room < height + 12 && box.top > height + 12 ? box.top - height - 6 : box.bottom + 6,
    });
  }, [view, from, entries.length, moved]);
  useEffect(() => {
    // Newer browsers return a promise here, which React would take for a cleanup function.
    void list.current?.querySelectorAll('.option')[current]?.scrollIntoView({ block: 'nearest' });
  }, [current]);

  useEffect(() => {
    return editor.captureKeys((event) => {
      if (event.key === 'Escape') cancelSuggestion(view.state, view.dispatch);
      else if (entries.length === 0) return false;
      else if (event.key === 'ArrowDown') setAt((current + 1) % entries.length);
      else if (event.key === 'ArrowUp') setAt((Math.max(current, 0) + entries.length - 1) % entries.length);
      else if (current < 0) {
        if (event.key === 'Enter') cancelSuggestion(view.state, view.dispatch);
        return false;
      }
      else if ((event.key === 'Enter' && !event.shiftKey) || event.key === 'Tab') entries[current]!.run();
      else return false;
      return true;
    });
  }, [editor, view, entries, current]);

  // Nothing fits: most likely an ordinary slash. An empty reference list is worth explaining, though.
  if (entries.length === 0 && (trigger === '/' || query)) return <div ref={list} hidden />;
  return (
    <div className="suggest" ref={list} style={place} role="listbox" aria-label={trigger === '@' ? t('References') : t('Insert')}>
      {entries.map((entry, i) => (
        <div key={entry.key} role="option" aria-selected={i === current} className="option" onPointerDown={(event) => event.preventDefault()} onMouseDown={(event) => event.preventDefault()} onClick={entry.run}>
          <span>{entry.name}</span>
          {entry.detail && <span className="option-detail">{entry.detail}</span>}
        </div>
      ))}
      <span className="visually-hidden" role="status">{entries[current] ? `${entries[current].name}, ${current + 1}/${entries.length}` : ''}</span>
      {entries.length === 0 && <p className="picker-empty">{t('Add a heading, equation, figure, table or source first. Then you can refer to it here.')}</p>}
    </div>
  );
}
