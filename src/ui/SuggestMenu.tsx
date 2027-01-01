import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { EditorState } from 'prosemirror-state';
import type { ModuloEditor } from '../editor/editor';
import { insertReference } from '../editor/insert';
import { numberingOf } from '../editor/plugins/numbers';
import { cancelSuggestion, replaceSuggestion, suggestKey, type Suggestion } from '../editor/plugins/suggest';
import { renderMath } from '../math/render';
import { referenceText, type Label } from '../numbering/numbering';
import type { Language } from '../numbering/terms';
import { ACTIONS, searchActions, usable, type Host } from './actions';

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

function preview({ kind, text }: Label): React.ReactNode {
  if (kind !== 'equation') return text;
  const { html, error } = renderMath(text, false);
  return error ? text : <span dangerouslySetInnerHTML={{ __html: html }} />;
}

export function SuggestMenu({ editor, state, host, language }: { editor: ModuloEditor; state: EditorState; host: Host; language: Language }) {
  const active = suggestKey.getState(state)!.active;
  return active ? <List key={active.from} active={active} editor={editor} state={state} host={host} language={language} /> : null;
}

function List({ active, editor, state, host, language }: { active: Suggestion; editor: ModuloEditor; state: EditorState; host: Host; language: Language }) {
  const [at, setAt] = useState(0);
  const [place, setPlace] = useState({ left: 0, top: 0 });
  const list = useRef<HTMLDivElement>(null);
  const { trigger, query, from } = active;

  const entries = useMemo<Entry[]>(() => {
    if (trigger === '@') {
      return referenceTargets(state, query, language).map(({ label, text }) => ({
        key: label.id, name: text, detail: preview(label), run: () => editor.run(replaceSuggestion(insertReference(label.id))),
      }));
    }
    // What applies is judged without the typed "/…", which is removed first.
    const actions = usable(SLASH_ACTIONS, state.apply(state.tr.delete(from, active.to)));
    return searchActions(actions, query).map((action) => ({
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
  }, [trigger, query, from, active.to, state, editor, host, language]);
  const current = Math.min(at, Math.max(0, entries.length - 1));

  useEffect(() => setAt(0), [query]);
  useLayoutEffect(() => {
    const box = editor.view.coordsAtPos(from);
    const { offsetHeight: height, offsetWidth: width } = list.current!;
    const room = (window.visualViewport?.height ?? window.innerHeight) - box.bottom;
    setPlace({
      left: Math.max(8, Math.min(box.left, window.innerWidth - width - 8)),
      top: room < height + 12 && box.top > height + 12 ? box.top - height - 6 : box.bottom + 6,
    });
  }, [editor, from, entries.length]);
  useEffect(() => {
    // Newer browsers return a promise here, which React would take for a cleanup function.
    void list.current?.children[current]?.scrollIntoView({ block: 'nearest' });
  }, [current]);

  useEffect(() => {
    return editor.captureKeys((event) => {
      if (event.key === 'Escape') cancelSuggestion(editor.state, editor.view.dispatch);
      else if (entries.length === 0) return false;
      else if (event.key === 'ArrowDown') setAt((current + 1) % entries.length);
      else if (event.key === 'ArrowUp') setAt((current + entries.length - 1) % entries.length);
      else if ((event.key === 'Enter' && !event.shiftKey) || event.key === 'Tab') entries[current]!.run();
      else return false;
      return true;
    });
  }, [editor, entries, current]);

  // Nothing fits: most likely an ordinary slash. An empty reference list is worth explaining, though.
  if (entries.length === 0 && (trigger === '/' || query)) return <div ref={list} hidden />;
  return (
    <div className="suggest" ref={list} style={place} role="listbox" aria-label={trigger === '@' ? 'References' : 'Insert'}>
      {entries.map((entry, i) => (
        <div key={entry.key} role="option" aria-selected={i === current} className="option" onPointerDown={(event) => event.preventDefault()} onMouseDown={(event) => event.preventDefault()} onClick={entry.run}>
          <span>{entry.name}</span>
          {entry.detail && <span className="option-detail">{entry.detail}</span>}
        </div>
      ))}
      {entries.length === 0 && <p className="picker-empty">Add a heading, equation, figure or table first. Then you can refer to it here.</p>}
    </div>
  );
}
