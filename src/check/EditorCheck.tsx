import { baseKeymap } from 'prosemirror-commands';
import { history, redo, undo } from 'prosemirror-history';
import { keymap } from 'prosemirror-keymap';
import { Schema, type Node } from 'prosemirror-model';
import { EditorState } from 'prosemirror-state';
import { EditorView } from 'prosemirror-view';
import 'prosemirror-view/style/prosemirror.css';
import { useEffect, useRef, useState } from 'react';
import type { Report } from './CheckPage';

const schema = new Schema({
  nodes: {
    doc: { content: 'paragraph+' },
    paragraph: { content: 'text*', parseDOM: [{ tag: 'p' }], toDOM: () => ['p', 0] },
    text: {},
  },
});

function judge(doc: Node): string {
  const lines: string[] = [];
  doc.forEach((paragraph) => void lines.push(paragraph.textContent.trim()));
  const found = lines.map((line) => `“${line}”`).join(' / ');
  if (!lines.some((line) => /next/i.test(line))) return '';
  const right = lines.length === 2 && /^(teh|the)$/i.test(lines[0]!) && /^next$/i.test(lines[1]!);
  return right ? `Passed. Lines: ${found}` : `Not as expected. Lines: ${found}`;
}

export function EditorCheck({ report }: { report: Report }) {
  const host = useRef<HTMLDivElement>(null);
  const [round, setRound] = useState(1);
  const [result, setResult] = useState('');

  useEffect(() => {
    let composedReturn = false;
    const view = new EditorView(host.current, {
      state: EditorState.create({
        schema,
        plugins: [history(), keymap({ 'Mod-z': undo, 'Mod-Shift-z': redo }), keymap(baseKeymap)],
      }),
      attributes: { 'aria-label': 'Typing test', autocorrect: 'on', autocapitalize: 'sentences', spellcheck: 'true' },
      handleDOMEvents: {
        beforeinput: (_view, event) => {
          if (event.inputType === 'insertParagraph' && event.isComposing) composedReturn = true;
          return false;
        },
      },
      dispatchTransaction(transaction) {
        view.updateState(view.state.apply(transaction));
        if (!transaction.docChanged) return;
        const verdict = judge(view.state.doc);
        const text = verdict && verdict + (composedReturn ? ' (Return during autocorrect)' : '');
        setResult(text);
        if (text) report(`Typing, round ${round}`, text);
      },
    });
    return () => view.destroy();
  }, [round]);

  return (
    <section>
      <h2>3. Typing</h2>
      <p>
        Type <b>teh</b>, press Return straight away, then type <b>next</b>. You should get two lines in that order. Do one
        round with your keyboard, then detach it and do one with the on-screen keyboard.
      </p>
      <div ref={host} className="editor" data-testid="editor" />
      <p className="result" data-testid="editor-result" role="status">{result}</p>
      <button onClick={() => { setRound(round + 1); setResult(''); }}>Start another round</button>
    </section>
  );
}
