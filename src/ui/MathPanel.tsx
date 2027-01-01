import { useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react';
import type { EditorState } from 'prosemirror-state';
import type { ModuloEditor } from '../editor/editor';
import { closeMath, mathFieldKey, updateMath } from '../editor/mathField';
import { applyCompletion, completions, insertLatex, nextGap } from '../math/complete';
import { renderMath } from '../math/render';
import { SYMBOLS } from '../math/symbols';
import { fromWords } from '../math/words';
import { useResize } from './useResize';
import { sayMathError } from '../math/say';
import { t } from '../i18n';

interface Props {
  editor: ModuloEditor;
  state: EditorState;
  /** The element the panel is placed in, which scrolls with the page. */
  frame: RefObject<HTMLElement | null>;
}

function Formula({ latex }: { latex: string }) {
  return <span dangerouslySetInnerHTML={{ __html: renderMath(latex, false).html }} />;
}

export function MathPanel({ editor, state, frame }: Props) {
  const pos = mathFieldKey.getState(state)!.pos;
  const node = pos === null ? null : state.doc.nodeAt(pos);
  // One panel per formula, so that the field starts fresh each time.
  return node && pos !== null ? <Field key={`${editor.fieldKey}`} editor={editor} pos={pos} latex={String(node.attrs.latex)} display={node.isBlock} numbered={node.attrs.numbered as boolean | undefined} frame={frame} /> : null;
}

function Field({ editor, pos, latex: stored, display, numbered, frame }: {
  editor: ModuloEditor;
  pos: number;
  latex: string;
  display: boolean;
  numbered: boolean | undefined;
  frame: RefObject<HTMLElement | null>;
}) {
  const field = useRef<HTMLTextAreaElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  // What is in the field stays as it was typed. The document gets it as LaTeX.
  const [typed, setTyped] = useState(stored);
  // A formula that came as LaTeX with signs which are read differently here, such as a star, stays LaTeX.
  const [read] = useState(() => (fromWords(stored) === stored ? fromWords : (source: string) => source));
  const latex = read(typed) === stored ? typed : stored;
  const [cursor, setCursor] = useState(latex.length);
  const [choice, setChoice] = useState(0);
  const [dismissed, setDismissed] = useState(false);
  const [symbols, setSymbols] = useState(0);
  const [place, setPlace] = useState<{ left: number; top: number } | null>(null);
  const resized = useResize(frame);
  const nextCursor = useRef<number | null>(null);
  const problem = useMemo(() => (stored.trim() ? renderMath(stored, display).error : null), [stored, display]);
  const suggestions = dismissed ? null : completions(latex, cursor);
  // A command that is still being typed isn't a mistake.
  const error = suggestions ? null : problem;

  useLayoutEffect(() => {
    const input = field.current!;
    input.focus({ preventScroll: true });
    input.setSelectionRange(input.value.length, input.value.length);
  }, []);

  useLayoutEffect(() => {
    const dom = editor.view.nodeDOM(pos);
    const box = frame.current?.getBoundingClientRect();
    if (!(dom instanceof HTMLElement) || !box || !panel.current) return;
    const at = dom.getBoundingClientRect();
    const width = panel.current.offsetWidth;
    const wanted = display ? at.left + at.width / 2 - width / 2 : at.left - 12;
    setPlace({ left: Math.max(8, Math.min(wanted - box.left, box.width - width - 8)), top: at.bottom - box.top + 8 });
  }, [editor, pos, latex, display, frame, resized]);

  useLayoutEffect(() => {
    if (nextCursor.current === null) return;
    field.current?.setSelectionRange(nextCursor.current, nextCursor.current);
    nextCursor.current = null;
  });

  // Long formulas get as many lines as they need.
  useLayoutEffect(() => {
    const input = field.current!;
    input.style.height = 'auto';
    input.style.height = `${input.scrollHeight + input.offsetHeight - input.clientHeight}px`;
  }, [latex]);

  // Only once it is in its place. Suggestions make the panel taller, so it may have to move again.
  const isPlaced = place !== null;
  const isTall = suggestions !== null;
  useLayoutEffect(() => {
    if (isPlaced) void panel.current?.scrollIntoView({ block: 'nearest' });
  }, [isPlaced, isTall]);

  // A tap anywhere else ends editing. The tap itself then places the cursor as usual.
  useEffect(() => {
    const outside = (event: PointerEvent) => {
      if (!panel.current?.contains(event.target as Node)) closeMath('after')(editor.state, editor.view.dispatch);
    };
    document.addEventListener('pointerdown', outside, true);
    return () => document.removeEventListener('pointerdown', outside, true);
  }, [editor]);

  const change = (value: string, at: number) => {
    setCursor(at);
    setChoice(0);
    setDismissed(false);
    setTyped(value);
    updateMath(read(value))(editor.state, editor.view.dispatch);
  };
  const replace = (result: { value: string; cursor: number }) => {
    nextCursor.current = result.cursor;
    change(result.value, result.cursor);
    field.current?.focus();
  };
  const insert = (text: string) => {
    const { selectionStart, selectionEnd } = field.current!;
    const selected = latex.slice(selectionStart, selectionEnd);
    // A selection goes into the first gap, so "a+b" becomes the top of a fraction.
    replace(insertLatex(latex, selectionStart, selectionEnd, selected ? text.replace('{}', `{${selected}}`) : text));
  };
  const leave = (side: 'before' | 'after' | 'next') => editor.run(closeMath(side));

  const onKeyDown = (event: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.nativeEvent.isComposing) return;
    const input = event.currentTarget;
    const { value } = input;
    const command = event.metaKey || event.ctrlKey;
    if (suggestions && !command) {
      const { items } = suggestions;
      const picked = items[Math.min(choice, items.length - 1)]!;
      const isDone = items[0]!.insert === value.slice(suggestions.from, suggestions.to);
      if (event.key === 'ArrowDown') setChoice((choice + 1) % items.length);
      else if (event.key === 'ArrowUp') setChoice((choice + items.length - 1) % items.length);
      else if (event.key === 'Tab' || (event.key === 'Enter' && !(isDone && choice === 0))) replace(applyCompletion(value, suggestions, picked));
      else if (event.key === 'Escape') setDismissed(true);
      else return finish(event);
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    finish(event);
  };
  /** Keys that leave the field. A command that is typed out completely doesn't keep them from working. */
  const finish = (event: React.KeyboardEvent<HTMLTextAreaElement>) => {
    const { selectionStart, selectionEnd, value } = event.currentTarget;
    const empty = selectionStart === selectionEnd;
    const command = event.metaKey || event.ctrlKey;
    if (event.key === 'Escape') leave('after');
    else if (event.key === 'Enter' && !(display && event.shiftKey)) leave('next');
    else if (event.key === 'Tab' && !event.shiftKey && nextGap(value, selectionEnd) !== selectionEnd) replace({ value, cursor: nextGap(value, selectionEnd) });
    else if (event.key === 'ArrowRight' && empty && selectionEnd === value.length) leave('after');
    else if (event.key === 'ArrowLeft' && empty && selectionStart === 0) leave('before');
    else if (event.key === 'Backspace' && value === '') leave('before');
    else if (command && event.key.toLowerCase() === 'e') leave('after');
    else return;
    event.preventDefault();
    event.stopPropagation();
  };

  return (
    <div
      className="math-panel"
      ref={panel}
      style={place ?? undefined}
      role="group"
      aria-label={display ? t('Equation') : t('Formula')}
      onKeyDown={(event) => {
        // Also from the symbols and the checkbox. The field stops its own keys before they get here.
        const isButton = (event.target as HTMLElement).tagName === 'BUTTON';
        if (event.key !== 'Escape' && (event.key !== 'Enter' || isButton || event.target === field.current)) return;
        leave(event.key === 'Enter' ? 'next' : 'after');
        event.preventDefault();
        event.stopPropagation();
      }}
    >
      <textarea
        ref={field}
        value={latex}
        rows={1}
        aria-label={t('Formula source')}
        aria-invalid={error !== null}
        placeholder={t('x^2, sqrt(a/b), or tap a symbol below')}
        autoComplete="off"
        autoCorrect="off"
        autoCapitalize="off"
        spellCheck={false}
        onChange={(event) => change(event.target.value, event.target.selectionStart)}
        onSelect={(event) => setCursor(event.currentTarget.selectionStart)}
        onKeyDown={onKeyDown}
      />
      {suggestions && (
        <div className="math-suggestions" role="listbox" aria-label={t('Suggestions')}>
          {suggestions.items.map((item, i) => (
            <button
              key={item.name}
              type="button"
              role="option"
              aria-selected={i === choice}
              onPointerDown={(event) => event.preventDefault()}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => replace(applyCompletion(latex, suggestions, item))}
            >
              <code>{item.name}</code>
              <Formula latex={item.insert.replaceAll('{}', '{\\square}')} />
            </button>
          ))}
        </div>
      )}
      <span className="visually-hidden" role="status">{suggestions ? `${t('Suggestion')}: ${suggestions.items[Math.min(choice, suggestions.items.length - 1)]!.name}` : ''}</span>
      <p className={error ? 'math-note is-error' : 'math-note'} role="status">
        {error !== null ? sayMathError(error) : `${nextGap(latex, cursor) === latex.length ? '' : `${t('Tab to the next gap.')} `}${display ? t('Return to finish, Shift Return for a new line') : t('Return to finish')}`}
      </p>
      <div className="symbols">
        <div className="symbol-groups">
          {SYMBOLS.map(({ label }, i) => (
            <button key={label} type="button" className="quiet" aria-pressed={i === symbols} onPointerDown={(e) => e.preventDefault()} onMouseDown={(e) => e.preventDefault()} onClick={() => setSymbols(i)}>
              {t(label)}
            </button>
          ))}
          {display && (
            <label className="numbered">
              <input
                type="checkbox"
                checked={numbered}
                onChange={(event) => editor.view.dispatch(editor.state.tr.setNodeAttribute(pos, 'numbered', event.target.checked))}
              />
              {t('Numbered')}
            </label>
          )}
        </div>
        <div className="symbol-row">
          {SYMBOLS[symbols]!.items.map(({ show, insert: text, name }) => (
            <button key={name} type="button" aria-label={t(name)} title={t(name)} onPointerDown={(e) => e.preventDefault()} onMouseDown={(e) => e.preventDefault()} onClick={() => insert(text)}>
              <Formula latex={show} />
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
