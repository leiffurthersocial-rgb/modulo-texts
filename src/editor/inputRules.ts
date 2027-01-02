import { closeHistory } from 'prosemirror-history';
import { InputRule, inputRules, textblockTypeInputRule, wrappingInputRule } from 'prosemirror-inputrules';
import type { Mark, ResolvedPos } from 'prosemirror-model';
import { NodeSelection, TextSelection, type EditorState, type Plugin, type Transaction } from 'prosemirror-state';
import { termsFor, type Language } from '../numbering/terms';
import { schema } from '../schema/schema';
import { setStyle } from './commands';
import { newId } from './ids';
import { fromWords } from '../math/words';
import { mathFieldKey } from './mathField';

const { nodes, marks } = schema;
type Handler = (state: EditorState, match: RegExpMatchArray, start: number, end: number) => Transaction | null;

/** Stands for anything in a line that isn't text, such as a formula or a footnote. */
const OBJECT = '\ufffc';

/** Quotes and dashes are improved while typing. Formulas and code need what was really typed. */
const asTyped = (text: string) =>
  text
    .replace(/[‘’‚‹›]/g, "'")
    .replace(/«\u00a0|\u00a0»|[“”„«»]/g, '"')
    .replace(/—/g, '---')
    .replace(/–/g, '--');

/** The text of a line up to a position, with one character for each object, so that positions match. */
function textBefore($pos: ResolvedPos): string {
  let text = '';
  $pos.parent.forEach((node, offset) => {
    if (offset >= $pos.parentOffset) return;
    text += node.isText ? node.text!.slice(0, $pos.parentOffset - offset) : OBJECT.repeat(node.nodeSize);
  });
  return text;
}

/** Whether the cursor is inside a formula or code that has been started with "$" or "`" but not finished. */
function unfinishedSource(text: string): '$' | '`' | null {
  for (let i = 0; i < text.length; i++) {
    const char = text[i]!;
    if (char === '\\') i++;
    else if (char === '`' || (char === '$' && !/[\w$]/.test(text[i - 1] ?? ''))) {
      if (!/[^\s$`]/.test(text[i + 1] ?? '')) continue;
      let end = i + 1;
      while (end < text.length && text[end] !== char) end += char === '$' && text[end] === '\\' ? 2 : 1;
      if (end >= text.length) return char as '$' | '`';
      i = end;
    }
  }
  return null;
}

/**
 * Wraps a rule so that it only runs where its positions are exact. ProseMirror counts a footnote's own text as
 * part of the line, which would otherwise make a rule replace the wrong piece.
 */
const exact =
  (handler: Handler): Handler =>
  (state, match, start, end) => {
    const typedBefore = match[0].slice(0, match[0].length - 1);
    const $end = state.doc.resolve(state.selection.from);
    return start >= $end.start() && textBefore($end).endsWith(typedBefore) ? handler(state, match, start, end) : null;
  };

const inline = (pattern: RegExp, handler: Handler) => new InputRule(pattern, exact(handler), { inCodeMark: false });

const marksAt = (state: EditorState, pos: number): readonly Mark[] => state.storedMarks ?? state.doc.resolve(pos).marks();

// Bold and italic. The marked text can't start or end with a space, nor with punctuation that faces away from
// it, so "(*) p < 0.05, (**)" stays as it is.
const BEFORE = '(^|[\\s([{“‘’„‚«‹–—])';
const inside = (char: string) => `([^\\s${char})\\]},.;:](?:[^${char}]*[^\\s${char}([{,])?)`;

function markRule(delimiter: string, mark: 'bold' | 'italic'): InputRule {
  const char = delimiter[0]!.replace('*', '\\*');
  const fence = char.repeat(delimiter.length);
  return inline(new RegExp(`${BEFORE}${fence}${inside(char)}${fence}$`), (state, match, start, end) => {
    if (unfinishedSource(textBefore(state.doc.resolve(end)))) return null;
    const open = start + match[1]!.length;
    const close = end - (delimiter.length - 1);
    return state.tr
      .delete(close, end)
      .addMark(open + delimiter.length, close, marks[mark]!.create())
      .delete(open, open + delimiter.length)
      .removeStoredMark(marks[mark]!);
  });
}

const codeRule = inline(/(^|[\s([{“‘’„‚«‹–—])`([^\s`](?:[^`]*[^\s`])?)`$/, (state, match, start, end) => {
  if (match[2]!.includes(OBJECT)) return null;
  const open = start + match[1]!.length;
  const around = state.doc.resolve(open + 1).marks();
  return state.tr
    .replaceWith(open, end, schema.text(asTyped(match[2]!), marks.code!.create().addToSet(around)))
    .removeStoredMark(marks.code!);
});

/** "$5k-" and "$20+" are amounts of money, not the start of a formula. */
const MONEY = /^\d[\d.,]*[kKmMbB]?[-+/,;:]+$/;

const mathRule = inline(/(^|[^\\\w$])\$((?:[^\s$\\]|\\.)(?:(?:[^$\\]|\\.)*(?:[^\s$\\]|\\.))?)\$$/, (state, match, start, end) => {
  const latex = fromWords(asTyped(match[2]!));
  const open = start + match[1]!.length;
  if (latex.includes(OBJECT) || MONEY.test(latex) || unfinishedSource(textBefore(state.doc.resolve(open))) === '`') return null;
  return state.tr.replaceWith(open, end, nodes.math_inline!.create({ latex }, null, marksAt(state, end)));
});

/** Replaces a line that holds nothing but the typed shortcut with a display equation. */
function displayMath(state: EditorState, typed: string, start: number, latex: string): Transaction | null {
  const $start = state.doc.resolve(start);
  if ($start.parent.type !== nodes.paragraph || $start.parent.textContent !== typed || $start.parent.content.size !== typed.length) return null;
  const index = $start.index(-1);
  const container = $start.node(-1);
  if (!container.canReplaceWith(index, index + 1, nodes.math_block!)) return null;
  const before = $start.before();
  const isLast = index === container.childCount - 1;
  const tr = state.tr.replaceWith(before, $start.after(), [
    nodes.math_block!.create({ latex, id: newId() }),
    ...(isLast ? [nodes.paragraph!.create()] : []),
  ]);
  return tr.setSelection(NodeSelection.create(tr.doc, before));
}

const displayMathRules = [
  new InputRule(/^\$\$\s$/, exact((state, match, start) => {
    const tr = displayMath(state, match[0].slice(0, -1), start, '');
    return tr && tr.setMeta(mathFieldKey, { pos: tr.selection.from, original: null });
  })),
  new InputRule(/^\$\$([^$]+)\$\$$/, exact((state, match, start) => displayMath(state, match[0].slice(0, -1), start, asTyped(match[1]!).trim()))),
];

/** Styles started from the keyboard only apply to body text, never to a title or caption. */
function onlyInBody(rule: InputRule, allowed: (state: EditorState, start: number) => boolean = () => true): InputRule {
  const { handler, match: pattern } = rule as unknown as { handler: Handler; match: RegExp };
  return new InputRule(pattern, exact((state, match, start, end) => {
    const $start = state.doc.resolve(start);
    return $start.parent.type === nodes.paragraph && $start.parentOffset === 0 && allowed(state, start) ? handler(state, match, start, end) : null;
  }));
}

const isPlainText = (state: EditorState, start: number) => state.doc.resolve(start).parent.children.every((node) => node.isText);

/** "l’", "qu’" and the like, after which a French word begins. */
const ELISION = /(?:^|[^\p{L}])(?:[cdjlmnst]|(?:jus|lors|puis|quoi)?qu)’$/iu;

function quoteRules(language: () => Language): InputRule[] {
  const opens = (text: string) => text === '' || /[\s([{“‘„‚«‹–—/\-]$/.test(text);
  const quote = (char: '"' | "'", choose: (before: string) => string) =>
    new InputRule(
      new RegExp(`${char}$`),
      (state, _match, start, end) => {
        const before = textBefore(state.doc.resolve(start));
        const atLineStart = state.doc.resolve(start).nodeBefore?.type === nodes.hard_break;
        return unfinishedSource(before) === '`' ? null : state.tr.insertText(choose(atLineStart ? '' : before), start, end);
      },
      { inCodeMark: false },
    );
  return [
    quote('"', (before) => termsFor(language()).quotes[opens(before) || (language() === 'fr' && ELISION.test(before)) ? 0 : 1]),
    quote("'", (before) => {
      const [open, close] = termsFor(language()).single;
      if (opens(before)) return open;
      const unclosed = open !== '‘' && before.lastIndexOf(open) > before.lastIndexOf(close);
      return unclosed ? close : '’';
    }),
  ];
}

const dashRule = (pattern: RegExp, dash: string) =>
  inline(pattern, (state, match, start, end) => {
    if (unfinishedSource(textBefore(state.doc.resolve(end))) === '`') return null;
    return state.tr.insertText(dash + (match[2] ?? ''), start + match[1]!.length, end);
  });

/** Signs that don't stand at the start of a line: "46 %" everywhere, and the French "oui ; non". */
const stays = (language: () => Language) =>
  inline(/(\S) ([%;:!?»])$/, (state, match, start, end) => {
    if ((match[2] === '%' ? !/\d/.test(match[1]!) : language() !== 'fr') || unfinishedSource(textBefore(state.doc.resolve(end)))) return null;
    return state.tr.insertText(`\u00a0${match[2]!}`, start + match[1]!.length, end);
  });

/** A rule that can be switched off. */
function onlyIf(wanted: () => boolean, rule: InputRule): InputRule {
  const { handler, match: pattern } = rule as unknown as { handler: Handler; match: RegExp };
  return new InputRule(pattern, (state, match, start, end) => (wanted() ? handler(state, match, start, end) : null), { inCodeMark: false });
}

/** A heading can't be in an abstract. So "# " there ends it and starts the first section. */
const afterAbstract = new InputRule(/^(#{1,3})\s$/, exact((state, match, start, end) => {
  const $start = state.doc.resolve(start);
  if ($start.depth !== 2 || $start.node(1).type !== nodes.abstract || $start.parentOffset !== 0) return null;
  let result: Transaction | null = null;
  const typed = state.tr.delete(start, end);
  setStyle(`heading${match[1]!.length as 1 | 2 | 3}`)(state.apply(typed), (tr) => (result = tr));
  for (const step of (result as Transaction | null)?.steps ?? []) typed.step(step);
  return result && typed.setSelection(TextSelection.create(typed.doc, (result as Transaction).selection.from));
}));

/** What can go over a long passage. */
const LONG = [markRule('**', 'bold'), markRule('*', 'italic'), markRule('_', 'italic')];

export function typingRules(language: () => Language, improve: () => boolean = () => true): Plugin {
  const rules = [
    onlyInBody(textblockTypeInputRule(/^(#{1,3})\s$/, nodes.heading!, (match) => ({ level: match[1]!.length, id: newId() }))),
    afterAbstract,
    onlyInBody(textblockTypeInputRule(/^```([\w+#-]*)\s$/, nodes.code_block!, (match) => ({ language: match[1] })), isPlainText),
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
    ...displayMathRules,
    mathRule,
    codeRule,
    ...LONG,
    // "--help" keeps its hyphens: a dash needs a word or a space on both sides.
    ...[
      dashRule(/([^\s-])---$/, '—'),
      dashRule(/([^\s–-])--$/, '–'),
      dashRule(/([^\s])–-$/, '—'),
      dashRule(/(\s)---(\s)$/, '—'),
      dashRule(/(\s)--(\s)$/, '–'),
      ...quoteRules(language),
      stays(language),
    ].map((rule) => onlyIf(improve, rule)),
  ];
  const plugin = inputRules({ rules: rules.map(asOwnStep) });
  // The library only looks at the last 500 characters. A theorem in italics is easily longer.
  const usual = plugin.props.handleTextInput!;
  plugin.props.handleTextInput = (view, from, to, text, insert) => {
    if (usual.call(plugin, view, from, to, text, insert)) return true;
    const $from = view.state.doc.resolve(from);
    if (view.composing || $from.parentOffset < 500 || (text !== '*' && text !== '_') || $from.parent.type.spec.code) return false;
    const before = textBefore($from) + text;
    for (const rule of LONG.map(asOwnStep) as unknown as { handler: Handler; match: RegExp }[]) {
      const match = rule.match.exec(before);
      const tr = match && rule.handler(view.state, match, from - (match[0].length - text.length), to);
      if (!tr) continue;
      view.dispatch(tr);
      return true;
    }
    return false;
  };
  return plugin;
}

/** Lets one undo take back just the automatic change and leave what was typed. Makes a copy, as some rules are shared. */
function asOwnStep(rule: InputRule): InputRule {
  const { handler } = rule as unknown as { handler: Handler };
  const own: Handler = (state, match, start, end) => {
    const tr = handler(state, match, start, end);
    return tr && closeHistory(tr);
  };
  return Object.assign(Object.create(Object.getPrototypeOf(rule) as object) as InputRule, rule, { handler: own });
}
