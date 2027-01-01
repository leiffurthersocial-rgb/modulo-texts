import { EditorState } from 'prosemirror-state';
import { expect, test } from 'vitest';
import { doc, equation, h, p, ref } from '../schema/build';
import { uniqueIds } from './ids';

const create = (d: ReturnType<typeof doc>) => EditorState.create({ doc: d, plugins: [uniqueIds()] });
const ids = (s: EditorState) => {
  const found: unknown[] = [];
  s.doc.descendants((node) => void ('id' in node.attrs && found.push(node.attrs.id)));
  return found;
};

test('new elements get an id', () => {
  const s = create(doc(p()));
  const next = s.apply(s.tr.insert(0, h(1, null, 'x')));
  expect(ids(next)[0]).toMatch(/^[a-z0-9]{8,}$/);
});

test('a pasted copy gets a new id and the original keeps its own, even when pasted above', () => {
  const s = create(doc(p('top'), equation('orig', 'x'), p(ref('orig'))));
  const next = s.apply(s.tr.insert(0, equation('orig', 'x')));
  const [copy, original] = ids(next);
  expect(original).toBe('orig');
  expect(copy).not.toBe('orig');
  expect(copy).toBeTruthy();
});

test('moving an element keeps its id', () => {
  const s = create(doc(equation('a', 'x'), p('end')));
  const tr = s.tr.delete(0, 1);
  expect(ids(s.apply(tr.insert(tr.doc.content.size, equation('a', 'x'))))).toEqual(['a']);
});

test('ordinary typing does not touch ids', () => {
  const s = create(doc(equation('a', 'x'), p('end')));
  expect(ids(s.apply(s.tr.insertText('!', s.doc.content.size - 1)))).toEqual(['a']);
});
