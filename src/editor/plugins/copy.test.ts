import { Slice } from 'prosemirror-model';
import { expect, test } from 'vitest';
import { doc, equation, footnote, h, math, n, p, ref, table } from '../../schema/build';
import { copiedText } from './copy';

test('text copied to other programs keeps formulas, references and footnotes', () => {
  const d = doc(
    h(1, 'i', 'Title'),
    p('See ', math('x^2'), ' in ', ref('e'), footnote('A ', math('y')), ' here', n('hard_break', null), 'next'),
    equation('e', 'a=b'),
    n('bullet_list', null, n('list_item', null, p('one')), n('list_item', null, p('two'))),
    table('t', 'Cap', [['a', 'b'], ['c', 'd']]),
  );
  expect(copiedText(new Slice(d.content, 0, 0), () => 'Eq. (1)')).toBe('Title\n\nSee $x^2$ in Eq. (1) [A $y$] here\nnext\n\n$$a=b$$\n\n- one\n- two\n\nCap\n\na\tb\nc\td');
});
