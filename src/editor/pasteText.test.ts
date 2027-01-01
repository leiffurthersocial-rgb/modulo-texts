import { Fragment, Slice } from 'prosemirror-model';
import { EditorState } from 'prosemirror-state';
import type { EditorView } from 'prosemirror-view';
import { expect, test, vi } from 'vitest';
import { cite, doc, n, p } from '../schema/build';
import { schema } from '../schema/schema';
import { pasteBetter } from './pasteText';
import { stateAt } from './testing';

function viewOf(state: EditorState) {
  const view = { state, isDestroyed: false, dispatch(tr: EditorState['tr']) { view.state = view.state.apply(tr); } };
  return view;
}
const atEnd = (body: ReturnType<typeof doc>) => stateAt(body, 'here');
const lines = (text: string) => new Slice(Fragment.fromArray(text.split(/\n+/).filter(Boolean).map((line) => p(line))), 1, 1);

test('a page with nothing but a formula and a citation isn’t empty', () => {
  const start = atEnd(doc(n('title', null, 'here'), p(n('math_inline', { latex: 'E=mc^2' }), cite('a'))));
  const view = viewOf(start.apply(start.tr.delete(1, 5)));
  const pasted = new Slice(Fragment.fromArray([n('title', null, 'Pasted'), p('Text')]), 1, 1);
  const done = pasteBetter(view as unknown as EditorView, '<h1>Pasted</h1><p>Text</p>', 'Pasted\nText', pasted, { onNotice: () => {}, onSources: () => {} });
  if (done) expect(view.state.doc.toString()).toContain('math_inline');
  expect(done).toBe(false);
});

test('pasted Markdown brings its sources along and says what was left out', async () => {
  const view = viewOf(atEnd(doc(n('title', null, 'T'), p('here'))));
  const notices: string[] = [];
  const sources: string[] = [];
  const text = '# One\n\nSee **this** [@a] and[^gone].\n\n```bibtex\n@book{a, author={Ann Arm}, title={T}, year={2001}}\n```\n\n[^other]: Lost words';
  expect(pasteBetter(view as unknown as EditorView, '', text, lines(text), { onNotice: (notice) => notices.push(notice), onSources: (found) => sources.push(found) })).toBe(true);
  await vi.waitFor(() => expect(notices).toHaveLength(1));
  expect(sources).toEqual([expect.stringContaining('@book{a')]);
  expect(notices[0]).toMatch(/turned into text/);
  expect(notices[0]).toMatch(/other/);
  expect(view.state.doc.child(1).type).not.toBe(schema.nodes.code_block);
});
