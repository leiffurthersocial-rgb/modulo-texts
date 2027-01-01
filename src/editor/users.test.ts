import { TextSelection, type EditorState } from 'prosemirror-state';
import { expect, test } from 'vitest';
import { doc, equation, figure, h, n, p } from '../schema/build';
import { completions } from '../math/complete';
import { endOfText, setStyle } from './commands';
import { removeFigure } from './insert';
import { typingRules } from './inputRules';
import { closeMath, insertMath, mathField, updateMath } from './mathField';
import { cancelSuggestion, offerReference, suggest, suggestKey } from './plugins/suggest';
import { run, stateAt, type } from './testing';

const plugins = [mathField(), suggest(), typingRules(() => 'en-GB')];
const show = (state: EditorState) => state.doc.children.map((node) => `${node.type.name}:${node.attrs.latex ?? node.textContent}`);
const equationAt = (state: EditorState) => run(run(run(state, insertMath('display')), updateMath('a=b')), closeMath('next'));

test('after a new equation, Return goes on with text and not with the next heading or paragraph', () => {
  expect(show(type(equationAt(stateAt(doc(p('one'), h(1, null, 'Next')), 'one', plugins)), 'where'))).toEqual(['paragraph:one', 'math_block:a=b', 'paragraph:where', 'heading:Next']);
  expect(show(type(equationAt(stateAt(doc(p('one'), p('Another one')), 'one', plugins)), 'where'))).toEqual(['paragraph:one', 'math_block:a=b', 'paragraph:where', 'paragraph:Another one']);
});

test('an equation put into the middle of a sentence leaves the sentence as it is', () => {
  expect(show(type(equationAt(stateAt(doc(p('one holds here')), 'one', plugins)), 'X'))).toEqual(['paragraph:one', 'math_block:a=b', 'paragraph:X holds here']);
});

test('commands are not completed in the middle of another one', () => {
  expect(completions('\\frac{a}{b}', 4)).toBeNull();
  expect(completions('\\fra', 4)?.items[0]?.name).toBe('\\frac');
  expect(completions('\\alp+1', 4)?.items[0]?.name).toBe('\\alpha');
});

test('the end of the text is before the list of sources', () => {
  const list = n('bibliography', null);
  const end = (body: Parameters<typeof stateAt>[0]) => run(stateAt(body, 'one'), endOfText).selection;
  expect(end(doc(p('one'), p('last'), list)).$head.parent.textContent).toBe('last');
  expect(end(doc(p('one'), p('last'), list)).$head.parentOffset).toBe(4);
  expect(end(doc(p('one'), p('last'))).$head.parentOffset).toBe(4);
});

test('deleting a figure leaves the cursor in text', () => {
  const list = n('bibliography', null);
  const state = run(stateAt(doc(p('one'), figure(null, 'a', 'Cap'), list), 'Cap'), removeFigure);
  expect(state.selection).toBeInstanceOf(TextSelection);
  expect(show(type(state, '!'))).toEqual(['paragraph:one!', 'bibliography:']);
  const between = run(stateAt(doc(equation(null, 'x'), figure(null, 'a', 'Cap'), list), 'Cap'), removeFigure);
  expect(show(type(between, '!'))).toEqual(['math_block:x', 'paragraph:!', 'bibliography:']);
  const before = run(stateAt(doc(p('one'), figure(null, 'a', 'Cap'), p('two')), 'Cap'), removeFigure);
  expect(show(type(before, '!'))).toEqual(['paragraph:one', 'paragraph:!two']);
});

test('a long passage becomes italic too', () => {
  const words = 'word '.repeat(150);
  const state = type(stateAt(doc(p('Q')), 'Q', plugins), ` *${words}end*`);
  expect(state.doc.firstChild!.childCount).toBe(2);
  expect(state.doc.firstChild!.lastChild!.marks.map((mark) => mark.type.name)).toEqual(['italic']);
  expect(state.doc.textContent).toBe(`Q ${words}end`);
});

test('an @ from the menu goes again if nothing was chosen, and a typed one stays', () => {
  const offered = run(stateAt(doc(p('one')), 'one', plugins), offerReference);
  expect(offered.doc.textContent).toBe('one @');
  expect(suggestKey.getState(offered)!.active?.query).toBe('');
  expect(run(offered, cancelSuggestion).doc.textContent).toBe('one');
  expect(run(type(offered, 'fig'), cancelSuggestion).doc.textContent).toBe('one @fig');
  expect(run(type(stateAt(doc(p('one')), 'one', plugins), ' @'), cancelSuggestion).doc.textContent).toBe('one @');
});

test('a search for a reference can have several words', () => {
  const state = type(stateAt(doc(p('one')), 'one', plugins), ' @number of poles');
  expect(suggestKey.getState(state)!.active?.query).toBe('number of poles');
  expect(suggestKey.getState(type(stateAt(doc(p('one')), 'one', plugins), ' /number of poles'))!.active).toBeNull();
});

test('a line between code boxes that becomes code joins them', () => {
  const box = (text: string) => n('code_block', { language: 'js' }, text);
  const state = run(stateAt(doc(box('a\nb\nc')), 'b'), setStyle('body'));
  expect(show(state)).toEqual(['code_block:a', 'paragraph:b', 'code_block:c']);
  const back = run(state, setStyle('code'));
  expect(show(back)).toEqual(['code_block:a\nb\nc']);
  expect(back.doc.firstChild!.attrs.language).toBe('js');
  expect(back.selection.$head.parentOffset).toBe(3);
});
