import { Fragment, Slice, type Node } from 'prosemirror-model';
import { EditorState, TextSelection } from 'prosemirror-state';
import { expect, test } from 'vitest';
import { doc, h, n, p } from '../schema/build';
import { pasteBlocks } from './pasteBlocks';

const li = (...words: string[]) => words.map((word) => n('list_item', null, p(word)));
type Blocks = Node[];
/** Pastes at the first place where a line starts with the given words, or "offset" letters behind it. */
function paste(blocks: Blocks, words: string, slice: Slice, offset = 0) {
  const d = doc(...blocks);
  let at = -1;
  d.descendants((node, pos) => void (at < 0 && node.isTextblock && (words ? node.textContent.startsWith(words) : !node.content.size) && (at = pos + 1 + offset)));
  const state = EditorState.create({ doc: d, selection: TextSelection.create(d, at) });
  const tr = pasteBlocks(state, slice);
  if (!tr) return null;
  tr.doc.check();
  return { text: tr.doc.toString(), cursor: `${tr.selection.$from.parent.textContent}|${tr.selection.$from.parentOffset}` };
}
const open = (...nodes: Blocks) => new Slice(Fragment.fromArray(nodes), 1, 1);
const modele = h(1, 'm', 'Modèle');

test('a whole line in front of a heading stays a line', () => {
  expect(paste([p('a'), modele], 'Modèle', open(p('moved'), h(1, 'x')))).toEqual({ text: 'doc(paragraph("a"), paragraph("moved"), heading("Modèle"))', cursor: 'Modèle|0' });
});

test('so does a whole section', () => {
  const list = n('bullet_list', null, ...li('b', 'c'));
  const made = paste([p('a'), modele], 'Modèle', open(h(2, 'y', 'Plantes'), list, h(1, 'x')))!;
  expect(made.text).toBe('doc(paragraph("a"), heading("Plantes"), bullet_list(list_item(paragraph("b")), list_item(paragraph("c"))), heading("Modèle"))');
});

test('the last of several pieces joins the line it is pasted into', () => {
  expect(paste([modele], 'Modèle', open(p('one'), p('two ')))).toEqual({ text: 'doc(paragraph("one"), heading("two Modèle"))', cursor: 'two Modèle|4' });
  expect(paste([p('x'), p()], '', open(p('one'), h(2, 'z', 'two')))).toBeNull();
});

test('a line pasted into another one doesn’t change what follows', () => {
  expect(paste([p('before after')], 'before', open(p('in'), h(1, 'x')), 7)!.text).toBe('doc(paragraph("before in"), paragraph("after"))');
});

test('a line pasted before an item becomes one', () => {
  expect(paste([n('bullet_list', null, ...li('b', 'c'))], 'c', open(p('new'), h(1, 'x')))!.text).toBe('doc(bullet_list(list_item(paragraph("b")), list_item(paragraph("new")), list_item(paragraph("c"))))');
});

test('an empty line keeps its place below', () => {
  expect(paste([p('x'), p()], '', open(h(2, 'z', 'two'), h(1, 'x')))!.text).toBe('doc(paragraph("x"), heading("two"), paragraph)');
});

test('words alone, and lines before a title, are left to the usual way', () => {
  expect(paste([modele], 'Modèle', open(p('word')))).toBeNull();
  expect(paste([n('title', null, 'T'), p('x')], 'T', open(p('moved'), h(1, 'x')))).toBeNull();
});
