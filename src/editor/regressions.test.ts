import { history, undo } from 'prosemirror-history';
import type { Node } from 'prosemirror-model';
import { AllSelection, EditorState, NodeSelection, TextSelection, type Selection } from 'prosemirror-state';
import type { EditorView } from 'prosemirror-view';
import { describe, expect, test } from 'vitest';
import type { Language } from '../numbering/terms';
import { doc, equation, footnote, h, math, n, p, ref, t } from '../schema/build';
import { setStyle, toggleList } from './commands';
import { uniqueIds } from './ids';
import { typingRules } from './inputRules';
import { editorKeys } from './keymap';
import { run, stateAt, type } from './testing';

const li = (...c: Parameters<typeof p>) => n('list_item', null, p(...c));
const create = (d: Node, selection?: (d: Node) => Selection, language: Language = 'en-GB') =>
  EditorState.create({
    doc: d,
    plugins: [typingRules(() => language), history(), uniqueIds()],
    selection: selection?.(d) ?? TextSelection.atStart(d),
  });
const range = (from: number, to: number) => (d: Node) => TextSelection.create(d, from, to);
const cursor = (pos: number) => (d: Node) => TextSelection.create(d, pos);
const words = (s: EditorState) => s.doc.toString();

/** Presses a key the way the editor does, where a command may look at the view between steps. */
function press(state: EditorState, key: string): EditorState {
  const view = {
    state,
    endOfTextblock: () => true,
    dispatch(tr: EditorState['tr']) {
      view.state = view.state.apply(tr);
    },
  };
  editorKeys[key]!(state, (tr) => view.dispatch(tr), view as unknown as EditorView);
  view.state.doc.check();
  return view.state;
}

describe('typing never destroys what is already there', () => {
  test('display math and code fences in front of existing text', () => {
    const d = doc(p('Energy ', math('E'), footnote('n')));
    expect(words(type(create(d), '$$ '))).toContain('Energy ');
    expect(words(type(create(d), '``` '))).toContain('math_inline');
    const fence = doc(p(math('E'), '```'));
    expect(words(press(stateAt(fence, '```'), 'Enter'))).toContain('math_inline');
  });

  test.each(['A^{*}B^{*}', 'f(*,*)', '\\pi_{*} f^{*} \\pi_{*}', '{_a}X{_b}', 'a \\$ b', "f''(x) -- \"y\""])(
    'the formula %s stays exactly as typed',
    (latex) => {
      const s = type(create(doc(p())), 'so $' + latex + '$');
      expect(s.doc.firstChild!.lastChild!.attrs.latex).toBe(latex);
    },
  );

  test.each(['a *b* c', 'f(*a*b)', 'echo $A:$B', 'say "x" --now'])('the code %s stays exactly as typed', (code) => {
    expect(type(create(doc(p())), '`' + code + '`').doc.eq(doc(p(t(code, 'code'))))).toBe(true);
  });

  test('Backspace after a code block keeps formulas and footnotes', () => {
    const d = doc(n('code_block', null, 'c'), p('a', math('x'), footnote('n')));
    const s = press(create(d, cursor(4)), 'Backspace');
    expect(s.doc.eq(d)).toBe(true);
    expect(s.selection.$from.parent.type.name).toBe('code_block');
    const plain = press(create(doc(n('code_block', null, 'c'), p('ab')), cursor(4)), 'Backspace');
    expect(words(plain)).toContain('"cab"');
  });

  test.each(['Backspace', 'Delete', 'Enter'])('%s from code into a paragraph keeps the rest of the paragraph', (key) => {
    const s = press(create(doc(n('code_block', null, 'code'), p('ab', math('x'))), range(3, 8)), key);
    expect(words(s)).toContain('math_inline');
    expect(s.doc.textContent).toBe('cob');
  });
});

describe('Return', () => {
  test('with a whole list selected above an equation', () => {
    const d = doc(n('bullet_list', null, li('a'), li('b')), equation('e', 'x'));
    expect(() => press(create(d, range(3, 9)), 'Enter')).not.toThrow();
  });

  test('with an abstract paragraph selected as a whole', () => {
    const d = doc(n('abstract', null, p('one')), p('z'));
    press(create(d, (x) => NodeSelection.create(x, 1)), 'Enter');
  });

  test('on a reference in the title keeps it', () => {
    const s = press(create(doc(n('title', null, 'T', ref('x')), p('z')), (x) => NodeSelection.create(x, 2)), 'Enter');
    expect(words(s)).toContain('cross_ref');
  });
});

describe('styles', () => {
  test('a heading keeps its id when its level changes, and code its language', () => {
    expect(run(create(doc(h(1, 'intro', 'I'))), setStyle('heading2')).doc.firstChild!.attrs).toEqual({ level: 2, id: 'intro', numbered: true });
    const s = run(create(doc(n('code_block', { language: 'r' }, 'x'), p('y')), range(1, 5)), setStyle('code'));
    expect(s.doc.firstChild!.attrs.language).toBe('r');
  });

  test('an abstract that holds only a formula is not overwritten', () => {
    const s = run(stateAt(doc(n('abstract', null, p(math('x'))), p('new')), 'new'), setStyle('abstract'));
    expect(s.doc.eq(doc(n('abstract', null, p(math('x')), p('new')), p()))).toBe(true);
  });

  test('reach everything selected, from the title on', () => {
    const title = run(create(doc(n('title', null, 'T'), p('one')), range(1, 6)), setStyle('heading1'));
    expect(words(title)).toBe('doc(heading("T"), heading("one"))');
    const abstract = run(create(doc(n('abstract', null, p('one'), p('two')), p()), range(2, 8)), setStyle('quote'));
    expect(words(abstract)).toBe('doc(quote(paragraph("one"), paragraph("two")), paragraph)');
  });

  test('apply across lists, quotes and equations, and to everything', () => {
    const d = doc(p('a'), n('bullet_list', null, li('b')), equation('e', 'x'), n('quote', null, p('c')));
    const s = run(create(d, (x) => new AllSelection(x)), setStyle('heading2'));
    expect(words(s)).toBe('doc(heading("a"), heading("b"), math_block, heading("c"))');
  });

  test('a list can be made from mixed text and inside a quote', () => {
    const mixed = run(create(doc(p('a'), h(1, null, 'b'), p('c')), range(1, 8)), toggleList('bullet_list'));
    expect(words(mixed)).toBe(
      'doc(bullet_list(list_item(paragraph("a")), list_item(paragraph("b")), list_item(paragraph("c"))))',
    );
    expect(words(run(stateAt(doc(n('quote', null, p('a'))), 'a'), toggleList('bullet_list')))).toContain('bullet_list');
  });

  test('applying Quote inside a quote changes nothing', () => {
    expect(setStyle('quote')(create(doc(n('quote', null, p('a'), p('b'), p('c'))), range(2, 6)))).toBe(false);
  });
});

describe('formatting around automatic changes', () => {
  test('italic goes on after a formula', () => {
    const s = type(press(create(doc(p())), 'Mod-i'), 'Let $x$ be');
    expect(s.doc.firstChild!.lastChild!.marks.map((m) => m.type.name)).toEqual(['italic']);
  });

  test('a quote mark replaces the selection', () => {
    expect(type(create(doc(p('a word b')), range(3, 7)), '"').doc.textContent).toBe('a “ b');
  });

  test.each([
    ['Backspace', '# '],
    ['Mod-z', '# '],
    ['Backspace', '$$ '],
    ['Mod-z', '**b**'],
  ])('%s right after %s takes back only the automatic change', (key, typed) => {
    const s = press(type(create(doc(p('x'), p()), cursor(4)), typed), key);
    expect(s.doc.child(1).textContent).toBe(typed);
  });

  test('a style is its own undo step', () => {
    const s = press(type(create(doc(p())), 'abc'), 'Mod-Alt-1');
    expect(words(run(s, undo))).toBe('doc(paragraph("abc"))');
  });
});

describe('typing rules leave ordinary scientific text alone', () => {
  test.each(['(*) p < 0.05, (**) p < 0.01', '*p<0.05,**p<0.01', '$5k-$10k', '$20+$30', '$5,$10', 'run --help'])('%s', (text) => {
    expect(type(create(doc(p())), text).doc.eq(doc(p(text)))).toBe(true);
  });

  test('an equation typed on its own line, and code languages with any name', () => {
    expect(type(create(doc(p())), '$$x=1$$').doc.firstChild!.attrs.latex).toBe('x=1');
    expect(type(create(doc(p())), '```R ').doc.firstChild!.attrs.language).toBe('R');
  });

  test('dashes between spaces', () => {
    expect(type(create(doc(p())), 'a -- b --- c').doc.textContent).toBe('a – b — c');
  });

  test('quotes after a hyphen, and single quotes in German', () => {
    expect(type(create(doc(p())), '"a"-"b"').doc.textContent).toBe('“a”-“b”');
    expect(type(create(doc(p()), undefined, 'de-DE'), "'ja'").doc.textContent).toBe('‚ja‘');
    expect(type(create(doc(p()), undefined, 'de-DE'), "'ja'").doc.textContent).toBe('‚ja‘');
    expect(type(create(doc(p()), undefined, 'de-DE'), "geht's").doc.textContent).toBe('geht’s');
  });
});
