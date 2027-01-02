import { ChevronDown, ChevronUp } from 'lucide-react';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { ModuloEditor } from '../editor/editor';
import { find, findKey, replaceAllFound, replaceFound, stepTo } from '../editor/find';
import { counted, formatNumber, t } from '../i18n';

/** Find and replace, in a corner, so that the text stays in view. */
export function FindBar({ editor, writable, className, onClose }: { editor: ModuloEditor; writable: boolean; className: string; onClose: () => void }) {
  const state = useSyncExternalStore(editor.subscribe, () => editor.state);
  const { matches, at } = findKey.getState(state)!;
  const [query, setQuery] = useState(() => {
    const { from, to, $from, $to } = editor.state.selection;
    const selected = $from.sameParent($to) ? editor.state.doc.textBetween(from, to) : '';
    return selected.length <= 80 ? selected : '';
  });
  const [instead, setInstead] = useState('');
  const [exact, setExact] = useState(false);
  const [done, setDone] = useState('');
  const field = useRef<HTMLInputElement>(null);
  useEffect(() => field.current?.select(), []);
  useEffect(() => {
    editor.search(find(query, exact));
    setDone('');
  }, [editor, query, exact]);
  useEffect(() => () => editor.endSearch(), [editor]);

  // Buttons without a use are only marked as such. Switched off, the one just pressed would lose the focus, and Escape would do nothing.
  const count = !query ? '' : matches.length ? t('{n} of {all}', { n: formatNumber(at + 1), all: formatNumber(matches.length) }) : t('Not found');
  return (
    <form
      className={`find-bar ${className}`}
      role="search"
      aria-label={t('Find and replace')}
      onSubmit={(event) => event.preventDefault()}
      onKeyDown={(event) => {
        if (event.key !== 'Escape') return;
        event.stopPropagation();
        onClose();
      }}
    >
      <input ref={field} type="text" aria-label={t('Find')} placeholder={t('Find')} autoComplete="off" autoCapitalize="off" autoCorrect="off" spellCheck={false} value={query} onChange={(event) => setQuery(event.target.value)} onKeyDown={(event) => {
        if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
        event.preventDefault();
        editor.search(stepTo(event.shiftKey ? -1 : 1));
      }} />
      <span className="find-count" role="status">{done || count}</span>
      <span className="find-steps">
        <button type="button" className="quiet" aria-label={t('Previous match')} aria-disabled={!matches.length} onClick={() => editor.search(stepTo(-1))}><ChevronUp aria-hidden size={20} /></button>
        <button type="button" className="quiet" aria-label={t('Next match')} aria-disabled={!matches.length} onClick={() => editor.search(stepTo(1))}><ChevronDown aria-hidden size={20} /></button>
      </span>
      {writable && (
        <>
          <input type="text" aria-label={t('Replace with')} placeholder={t('Replace with')} autoComplete="off" autoCapitalize="off" autoCorrect="off" spellCheck={false} value={instead} onChange={(event) => setInstead(event.target.value)} onKeyDown={(event) => {
            if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
            event.preventDefault();
            editor.search(replaceFound(instead));
          }} />
          <button type="button" aria-disabled={!matches.length} onClick={() => editor.search(replaceFound(instead))}>{t('Replace')}</button>
          <button type="button" aria-disabled={!matches.length} onClick={() => {
            const n = matches.length;
            if (!n) return;
            editor.search(replaceAllFound(instead));
            setDone(counted(n, '{n} replaced', '{n} replaced'));
          }}>{t('All')}</button>
        </>
      )}
      <label className="find-exact"><input type="checkbox" checked={exact} onChange={(event) => setExact(event.target.checked)} /> {t('Same capitals')}</label>
      <button type="button" className="quiet find-close" onClick={onClose}>{t('Close')}</button>
    </form>
  );
}
