import { InputRule, inputRules, textblockTypeInputRule, wrappingInputRule } from 'prosemirror-inputrules';
import { NodeSelection, type EditorState, type Plugin, type Transaction } from 'prosemirror-state';
import { termsFor, type Language } from '../numbering/terms';
import { schema } from '../schema/schema';

const { nodes, marks } = schema;
type Handler = (state: EditorState, match: RegExpMatchArray, start: number, end: number) => Transaction | null;

/** Quotes and dashes are improved while typing. Formulas and code need what was really typed. */
const asTyped = (text: string) =>
  text.replace(/[‘’]/g, "'").replace(/«\u00a0|\u00a0»|[“”„«»]/g, '"').replace(/—/g, '---').replace(/–/g, '--');

/**
 * A rule inside a line. Footnotes take more room in the document than in the text a rule sees, so the
 * positions are checked before anything is replaced.
 */
function inline(pattern: RegExp, handler: Handler): InputRule {
  return new InputRule(
    pattern,
    (state, match, start, end) =>
      state.doc.textBetween(start, end, null, '\ufffc') === match[0].slice(0, end - start) ? handler(state, match, start, end) : null,
    { inCodeMark: false },
  );
}

const BEFORE = '(^|[\\s([{“‘„«–—])';
const INSIDE = (delimiter: string) => `([^\\s${delimiter}](?:[^${delimiter}]*[^\\s${delimiter}])?)`;

function markRule(delimiter: string, mark: 'bold' | 'italic'): InputRule {
  const char = delimiter[0]!.replace('*', '\\*');
  const fence = char.repeat(delimiter.length);
  return inline(new RegExp(`${BEFORE}${fence}${INSIDE(char)}${fence}$`), (state, match, start, end) => {
    const open = start + match[1]!.length;
    const close = end - (delimiter.length - 1);
    return state.tr
      .delete(close, end)
      .addMark(open + delimiter.length, close, marks[mark]!.create())
      .delete(open, open + delimiter.length)
      .removeStoredMark(marks[mark]!);
  });
}

const codeRule = inline(new RegExp(`${BEFORE}\`${INSIDE('`')}\`$`), (state, match, start, end) => {
  if (match[2]!.includes('\ufffc')) return null;
  return state.tr
    .replaceWith(start + match[1]!.length, end, schema.text(asTyped(match[2]!), [marks.code!.create()]))
    .removeStoredMark(marks.code!);
});

const mathRule = inline(/(^|[^\\\w$])\$([^\s$](?:[^$]*[^\s$\\])?)\$$/, (state, match, start, end) => {
  const latex = asTyped(match[2]!);
  // "$5-$" is a price range, not a formula.
  if (latex.includes('\ufffc') || /^\d[\d.,]*(-+|\/)$/.test(latex)) return null;
  return state.tr.replaceWith(start + match[1]!.length, end, nodes.math_inline!.create({ latex }));
});

const displayMathRule = new InputRule(/^\$\$\s$/, (state, _match, start) => {
  const $start = state.doc.resolve(start);
  const index = $start.index(-1);
  const isLast = index === $start.node(-1).childCount - 1;
  if ($start.parent.type !== nodes.paragraph || !$start.node(-1).canReplaceWith(index, index + 1, nodes.math_block!)) return null;
  const before = $start.before();
  const tr = state.tr.replaceWith(before, $start.after(), [
    nodes.math_block!.create(),
    ...(isLast ? [nodes.paragraph!.create()] : []),
  ]);
  return tr.setSelection(NodeSelection.create(tr.doc, before));
});

/** Styles started from the keyboard only apply to body text, never to a title or caption. */
function onlyInBody(rule: InputRule): InputRule {
  const { handler } = rule as unknown as { handler: Handler };
  return new InputRule((rule as unknown as { match: RegExp }).match, (state, match, start, end) =>
    state.doc.resolve(start).parent.type === nodes.paragraph ? handler(state, match, start, end) : null,
  );
}

function quoteRules(language: () => Language): InputRule[] {
  const opens = (state: EditorState, pos: number) => {
    const before = state.doc.resolve(pos).nodeBefore;
    return !before || before.type === nodes.hard_break || (before.isText && /[\s([{“‘„«–—]$/.test(before.text!));
  };
  return [
    new InputRule(/"$/, (state, _m, _s, end) => state.tr.insertText(termsFor(language()).quotes[opens(state, end) ? 0 : 1], end), { inCodeMark: false }),
    new InputRule(/'$/, (state, _m, _s, end) => state.tr.insertText(opens(state, end) ? '‘' : '’', end), { inCodeMark: false }),
  ];
}

export function typingRules(language: () => Language): Plugin {
  return inputRules({
    rules: [
      onlyInBody(textblockTypeInputRule(/^(#{1,3})\s$/, nodes.heading!, (match) => ({ level: match[1]!.length }))),
      onlyInBody(textblockTypeInputRule(/^```([a-z]*)\s$/, nodes.code_block!, (match) => ({ language: match[1] }))),
      onlyInBody(wrappingInputRule(/^>\s$/, nodes.quote!)),
      onlyInBody(wrappingInputRule(/^[-*]\s$/, nodes.bullet_list!)),
      onlyInBody(
        wrappingInputRule(
          /^(\d{1,3})\.\s$/,
          nodes.ordered_list!,
          (match) => ({ start: Number(match[1]) }),
          (match, list) => list.childCount + (list.attrs.start as number) === Number(match[1]),
        ),
      ),
      displayMathRule,
      mathRule,
      codeRule,
      markRule('**', 'bold'),
      markRule('*', 'italic'),
      markRule('_', 'italic'),
      inline(/--$/, (state, _m, start, end) => state.tr.insertText('–', start, end)),
      inline(/–-$/, (state, _m, start, end) => state.tr.insertText('—', start, end)),
      ...quoteRules(language),
    ],
  });
}
