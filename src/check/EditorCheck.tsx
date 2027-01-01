import type { Node } from 'prosemirror-model';
import { useEffect, useRef, useState } from 'react';
import { ModuloEditor } from '../editor/editor';
import { doc, p } from '../schema/build';
import { DEFAULT_SETTINGS } from '../schema/settings';
import { layoutFor } from '../template/layout';
import { pageStyle } from '../ui/pageStyle';
import type { Report } from './CheckPage';

function judge(body: Node): string {
  const lines = body.children.map((node) => node.textContent.trim());
  const found = lines.map((line) => `“${line}”`).join(' / ');
  if (!lines.some((line) => /next/i.test(line))) return '';
  const right = lines.length === 2 && /^(teh|the)$/i.test(lines[0]!) && /^next$/i.test(lines[1]!);
  return right ? `Passed. Lines: ${found}` : `Not as expected. Lines: ${found}`;
}
const has = (body: Node, test: (node: Node) => boolean) => {
  let found = false;
  body.descendants((node) => void (found ||= test(node)));
  return found;
};

/** What to type, and how it shows in the document. Each stays green once it was seen. */
const TASKS: { name: string; how: string; done: (body: Node, pasted: boolean, undone: boolean) => boolean }[] = [
  { name: 'Bold', how: 'type **word** with the stars', done: (body) => has(body, (node) => node.marks.some((mark) => mark.type.name === 'bold')) },
  { name: 'Heading', how: 'on a new line, type # and a space', done: (body) => has(body, (node) => node.type.name === 'heading') },
  { name: 'List', how: 'on a new line, type - and a space', done: (body) => has(body, (node) => node.type.name === 'bullet_list') },
  {
    name: 'Out of a code box', how: 'type ``` and press Return, then a word, then Return three times, then another word',
    done: (body) => body.children.some((node, i) => node.type.name === 'code_block' && !!node.textContent && !!body.maybeChild(i + 1)?.textContent),
  },
  { name: 'Paste', how: 'copy something in another app and paste it here', done: (_body, pasted) => pasted },
  { name: 'Undo', how: 'press Cmd Z, or swipe left with three fingers', done: (_body, _pasted, undone) => undone },
];

export function EditorCheck({ report }: { report: Report }) {
  const host = useRef<HTMLDivElement>(null);
  const [round, setRound] = useState(1);
  const [result, setResult] = useState('');
  const [done, setDone] = useState<readonly string[]>([]);

  useEffect(() => {
    let composedReturn = false;
    let verdict = '';
    let pasted = false;
    let undone = false;
    const kinds = new Set<string>();
    const seen = new Set<string>();
    const place = host.current!;
    const look = (body: Node) => {
      for (const task of TASKS) if (task.done(body, pasted, undone)) seen.add(task.name);
      setDone([...seen]);
      report(`Typing, round ${round}, done`, [...seen].join(', ') || 'nothing yet');
      report(`Typing, round ${round}, kinds of input`, [...kinds].join(', ') || 'none');
    };
    const editor = new ModuloEditor({
      place, body: doc(p()), settings: DEFAULT_SETTINGS, images: () => Promise.resolve(null), onImages: () => {}, onNotice: () => {},
      onChange: (body) => {
        look(body);
        if (verdict) return;
        const found = judge(body);
        if (!found) return;
        verdict = found + (composedReturn ? ' (Return during autocorrect)' : '');
        setResult(verdict);
        report(`Typing, round ${round}`, verdict);
      },
    });
    const beforeInput = (event: InputEvent) => {
      kinds.add(event.inputType);
      if (event.inputType === 'insertParagraph' && event.isComposing) composedReturn = true;
      if (event.inputType === 'historyUndo') undone = true;
    };
    const keys = (event: KeyboardEvent) => void ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'z' && (undone = true));
    const paste = (event: ClipboardEvent) => {
      pasted = true;
      const data = event.clipboardData;
      report(`Typing, round ${round}, pasted`, `${[...(data?.types ?? [])].join(', ')} (${data?.getData('text/html').length ?? 0} characters of HTML)`);
    };
    place.addEventListener('beforeinput', beforeInput, true);
    place.addEventListener('keydown', keys, true);
    place.addEventListener('paste', paste, true);
    return () => {
      place.removeEventListener('beforeinput', beforeInput, true);
      place.removeEventListener('keydown', keys, true);
      place.removeEventListener('paste', paste, true);
      editor.destroy();
    };
  }, [round]);

  return (
    <section>
      <h2>4. Typing</h2>
      <p>
        First type <b>teh</b>, press Return straight away, then type <b>next</b>. You should get two lines in that order. Then
        go through the list. Do one round with your keyboard, then detach it and do one with the on-screen keyboard.
      </p>
      <div ref={host} className="sheet" style={pageStyle(layoutFor(DEFAULT_SETTINGS), 1)} data-testid="editor" />
      <p className="result" data-testid="editor-result" role="status">{result}</p>
      <ul className="checks">
        {TASKS.map(({ name, how }) => (
          <li key={name} data-testid={`task-${name}`} data-status={done.includes(name) ? 'passed' : 'open'}>
            <span aria-label={done.includes(name) ? 'Done' : 'Open'}>{done.includes(name) ? '✓' : '○'}</span><div><b>{name}:</b> {how}</div>
          </li>
        ))}
      </ul>
      <button onClick={() => { setRound(round + 1); setResult(''); setDone([]); }}>Start another round</button>
    </section>
  );
}
