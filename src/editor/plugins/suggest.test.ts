import { TextSelection } from 'prosemirror-state';
import { expect, test } from 'vitest';
import { doc, n, p } from '../../schema/build';
import { stateAt, type } from '../testing';
import { cancelSuggestion, replaceSuggestion, suggest, suggestKey } from './suggest';

const typed = (text: string, d = doc(p('ab '))) => type(stateAt(d, d.textContent, [suggest()]), text);
const active = (s: ReturnType<typeof typed>) => suggestKey.getState(s)!.active;

test('opens after a space and follows what is typed', () => {
  expect(active(typed('/'))).toMatchObject({ trigger: '/', query: '' });
  expect(active(typed('/tab'))).toMatchObject({ trigger: '/', query: 'tab', from: 4 });
  expect(active(typed('@fig'))).toMatchObject({ trigger: '@', query: 'fig' });
});

test.each(['and/or', 'me@home', '1/2'])('stays closed for "%s"', (text) => {
  expect(active(typed(text))).toBeNull();
});

test('closes when the cursor leaves, on a second space, and in code', () => {
  expect(active(typed('/a b c'))).toBeNull();
  const s = typed('/ta');
  expect(active(s.apply(s.tr.setSelection(TextSelection.create(s.doc, 1))))).toBeNull();
  expect(active(typed(' /', doc(n('code_block', null, 'x'))))).toBeNull();
});

test('stays closed for the same text once cancelled, and opens again for a new one', () => {
  let s = typed('/t');
  cancelSuggestion(s, (tr) => (s = s.apply(tr)));
  expect(active(s)).toBeNull();
  s = type(s, 'a');
  expect(active(s)).toBeNull();
  expect(active(type(s, ' /'))).not.toBeNull();
});

test('choosing something removes the typed text first', () => {
  const s = typed('/ta');
  let docText = '';
  replaceSuggestion((state, dispatch) => {
    docText = state.doc.textContent;
    dispatch?.(state.tr.insertText('X'));
    return true;
  })(s, () => {});
  expect(docText).toBe('ab ');
});
