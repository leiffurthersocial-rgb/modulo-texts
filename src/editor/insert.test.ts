import { GapCursor } from 'prosemirror-gapcursor';
import { EditorState, NodeSelection, TextSelection } from 'prosemirror-state';
import { expect, test } from 'vitest';
import { cite, doc, equation, footnote, h, math, n, p, ref, table } from '../schema/build';
import { setStyle, toggleList } from './commands';
import { exitCaption, headerRow, insertBlock, insertFootnote, insertReference, insertTable, onOwnLine, removeColumn, removeFigure, removeRow, safeBackspace, setLink, toAddress, typeOnSelectedNode } from './insert';
import { insertMath, mathField } from './mathField';
import { run, stateAt } from './testing';

test('a table goes below the current line and the cursor into its first cell', () => {
  const s = run(stateAt(doc(p('ab'), p('c')), 'a'), insertTable(2, 2));
  expect(s.doc.child(1).type.name).toBe('table_figure');
  expect(s.doc.child(1).child(1).childCount).toBe(2);
  expect(s.doc.child(1).child(1).firstChild!.firstChild!.type.name).toBe('table_header');
  expect(s.selection.$from.node(-1).type.name).toBe('table_header');
  expect(s.doc.childCount).toBe(3);
});

test('a block at the very end is followed by a line to go on writing', () => {
  const s = run(stateAt(doc(p('ab')), 'ab'), insertBlock('page_break'));
  expect(s.doc.eq(doc(p('ab'), n('page_break', null), p()))).toBe(true);
  expect(s.selection.$from.index(0)).toBe(2);
});

test('inserting from inside a table or a list puts the block after it', () => {
  const d = doc(table('t', '', [['cell']]), p('x'));
  expect(run(stateAt(d, 'cell'), insertBlock('toc')).doc.child(1).type.name).toBe('toc');
  const list = doc(n('bullet_list', null, n('list_item', null, p('item'))), p('x'));
  expect(run(stateAt(list, 'item'), insertBlock('toc')).doc.child(1).type.name).toBe('toc');
});

test('from the title, a block lands below all front matter', () => {
  const s = run(stateAt(doc(n('title', null, 'T'), n('authors', null, 'A'), p('x')), 'T'), insertBlock('toc'));
  expect(s.doc.child(2).type.name).toBe('toc');
});

const cursorAt = (d: ReturnType<typeof doc>, pos: number) => EditorState.create({ doc: d, selection: TextSelection.create(d, pos) });

test('an empty line is replaced instead of left behind', () => {
  expect(run(cursorAt(doc(p('a'), p(), p('b')), 4), insertBlock('toc')).doc.eq(doc(p('a'), n('toc', null), p('b')))).toBe(true);
});

test('references and footnotes', () => {
  const s = run(stateAt(doc(equation('e', 'x'), p('see ')), 'see '), insertReference('e'));
  expect(s.doc.eq(doc(equation('e', 'x'), p('see ', ref('e'))))).toBe(true);
  expect(run(stateAt(doc(p('ab')), 'a'), insertFootnote).doc.eq(doc(p('a', footnote(), 'b')))).toBe(true);
  expect(insertFootnote(stateAt(doc(n('code_block', null, 'ab')), 'a'))).toBe(false);
});

test('links: added, changed, removed, and never unsafe', () => {
  const s = stateAt(doc(p('see here now')), 'here', [], true);
  const linked = run(s, setLink('example.org'));
  expect(linked.doc.toString()).toContain('link("here")');
  expect(linked.doc.firstChild!.child(1).marks[0]!.attrs.href).toBe('https://example.org');
  const inside = stateAt(linked.doc, 'he');
  expect(run(inside, setLink('https://b.org')).doc.firstChild!.child(1).marks[0]!.attrs.href).toBe('https://b.org');
  expect(run(inside, setLink('')).doc.eq(s.doc)).toBe(true);
  expect(setLink('javascript:alert(1)')(s)).toBe(false);
});

test('Backspace selects a footnote before it can delete it', () => {
  const s = run(cursorAt(doc(p('a', footnote('note'), 'b')), 8), safeBackspace);
  expect(s.selection.toJSON()).toMatchObject({ type: 'node', anchor: 2 });
});

test('Return in a caption goes on below the figure', () => {
  const s = run(stateAt(doc(n('figure', { id: 'f' }, n('caption', null, 'cap')), p('x')), 'ca'), exitCaption);
  expect(s.doc.childCount).toBe(3);
  expect(s.selection.$from.index(0)).toBe(1);
  expect(s.doc.firstChild!.textContent).toBe('cap');
});

test('a figure can be removed, also when it is the only thing there', () => {
  expect(run(stateAt(doc(table('t', 'cap', [['a']])), 'a'), removeFigure).doc.eq(doc(p()))).toBe(true);
  expect(run(stateAt(doc(h(1, null, 'x'), table('t', 'cap', [['a']])), 'a'), removeFigure).doc.eq(doc(h(1, null, 'x')))).toBe(true);
});

test('typing never replaces a selected element', () => {
  const selected = (d: ReturnType<typeof doc>, pos: number) => EditorState.create({ doc: d, plugins: [mathField()], selection: NodeSelection.create(d, pos) });
  const block = doc(n('figure', { id: 'f' }, n('caption', null, 'cap')), p('x'));
  expect(run(selected(block, 0), typeOnSelectedNode('a')).doc.toString()).toBe('doc(figure(caption("cap")), paragraph("a"), paragraph("x"))');
  expect(run(selected(doc(p('a', footnote('n'), 'b')), 2), typeOnSelectedNode('z')).doc.eq(doc(p('a', footnote('n'), 'zb')))).toBe(true);
  expect(run(selected(doc(p('a', math('x'))), 2), typeOnSelectedNode('+')).doc.eq(doc(p('a', math('x+'))))).toBe(true);
});

test('typing in front of a formula is ordinary typing', () => {
  expect(typeOnSelectedNode('z')(cursorAt(doc(p('a', math('x'))), 2))).toBe(false);
});

test('addresses: a DOI becomes a link to it, words with spaces are refused', () => {
  expect(toAddress('10.1000/xyz123')).toBe('https://doi.org/10.1000/xyz123');
  expect(toAddress('doi:10.1000/xyz123')).toBe('https://doi.org/10.1000/xyz123');
  expect(toAddress('not a link')).toBeNull();
  expect(toAddress('example.org/a b')).toBeNull();
  expect(toAddress('me@example.org')).toBe('mailto:me@example.org');
});

test('the header row is always the first one', () => {
  const s = run(stateAt(doc(table('t', '', [['a', 'b'], ['c', 'd']]), p('x')), 'c'), headerRow);
  const types = (d: typeof s.doc) => d.firstChild!.child(1).children.map((row) => row.firstChild!.type.name);
  expect(types(s.doc)).toEqual(['table_cell', 'table_cell']);
  expect(types(run(s, headerRow).doc)).toEqual(['table_header', 'table_cell']);
});

test('the last row and column can’t be deleted', () => {
  const s = stateAt(doc(table('t', '', [['a']]), p('x')), 'a');
  expect(removeRow(s)).toBe(false);
  expect(removeColumn(s)).toBe(false);
  expect(removeRow(stateAt(doc(table('t', '', [['a'], ['b']]), p('x')), 'b'))).toBe(true);
});

test('nothing but text goes into a footnote', () => {
  const s = EditorState.create({ doc: footnote('note') });
  for (const command of [insertTable(2, 2), insertBlock('toc'), insertFootnote, setStyle('heading1'), toggleList('bullet_list'), insertMath('display')]) expect(command(s)).toBe(false);
  expect(run(s, insertReference('e')).doc.childCount).toBe(2);
});

test('with the cursor between two blocks, an action first makes a line there', () => {
  const d = doc(equation('a', 'x'), equation('b', 'y'), p('end'));
  const s = EditorState.create({ doc: d, selection: new GapCursor(d.resolve(1)) });
  expect(run(s, onOwnLine(setStyle('heading1'))).doc.children.map((c) => c.type.name)).toEqual(['math_block', 'heading', 'math_block', 'paragraph']);
});

test('typing on a selected citation goes on behind it, letter after letter', () => {
  let state = EditorState.create({ doc: doc(p('a', cite('k'), 'z')) });
  state = state.apply(state.tr.setSelection(NodeSelection.create(state.doc, 2)));
  for (const letter of 'S. 4') {
    if (state.selection instanceof NodeSelection) state = run(state, typeOnSelectedNode(letter));
    else state = state.apply(state.tr.insertText(letter));
  }
  expect(state.doc.textContent).toBe('aS. 4z');
});
