import { Schema, type MarkSpec, type Node, type NodeSpec } from 'prosemirror-model';
import { tableNodes } from 'prosemirror-tables';

/** Elements that can only appear once, at the top, in this order. */
export const FRONT_MATTER = ['title', 'subtitle', 'authors', 'affiliation', 'abstract'] as const;
export type FrontMatter = (typeof FRONT_MATTER)[number];

const SAFE_LINK = /^(https?:|mailto:)/i;
export const isSafeLink = (href: unknown): href is string => typeof href === 'string' && SAFE_LINK.test(href);

const id = { default: null, validate: 'string|null' } as const;
const text = (fallback = '') => ({ default: fallback, validate: 'string' });
const flag = (fallback: boolean) => ({ default: fallback, validate: 'boolean' });
const check = (test: (value: unknown) => boolean, what: string) => (value: unknown) => {
  if (!test(value)) throw new RangeError(`Invalid ${what}: ${String(value)}`);
};
const range = (low: number, high: number, what: string) =>
  check((v) => typeof v === 'number' && Number.isFinite(v) && v >= low && v <= high, what);

const frontLine = (name: string, tag = 'p'): NodeSpec => ({
  content: 'inline*',
  defining: true,
  parseDOM: [{ tag: `${tag}[data-front="${name}"]`, priority: 70 }],
  toDOM: () => [tag, { 'data-front': name }, 0],
});

const tables = tableNodes({
  cellContent: 'paragraph+',
  cellAttributes: {
    align: {
      default: 'left',
      validate: check((v) => v === 'left' || v === 'center' || v === 'right', 'alignment'),
      getFromDOM: (dom) => (['center', 'right'].includes(dom.style.textAlign) ? dom.style.textAlign : 'left'),
      setDOMAttr: (value, attrs) => {
        if (value !== 'left') attrs.style = `${attrs.style ?? ''}text-align: ${value};`;
      },
    },
  },
});

/** Where a pasted list starts. Anything unusual starts at 1. */
const listStart = (value: string | null) => {
  const start = Number.parseInt(value ?? '1', 10);
  return start >= 0 && start <= 1e6 ? start : 1;
};

const nodes: Record<string, NodeSpec> = {
  doc: { content: 'title? subtitle? authors? affiliation? abstract? block+' },

  paragraph: {
    content: 'inline*',
    group: 'block',
    /** Whether the first line starts further in. Null leaves it to the document's settings. */
    attrs: { indent: { default: null, validate: 'boolean|null' } },
    parseDOM: [{ tag: 'p', getAttrs: (dom) => ({ indent: ({ true: true, false: false } as Record<string, boolean>)[dom.getAttribute('data-indent') ?? ''] ?? null }) }],
    toDOM: ({ attrs }) => ['p', { 'data-indent': attrs.indent === null ? null : String(attrs.indent) }, 0],
  },

  title: frontLine('title', 'h1'),
  subtitle: frontLine('subtitle'),
  authors: frontLine('authors'),
  affiliation: frontLine('affiliation'),
  abstract: {
    content: 'paragraph+',
    defining: true,
    parseDOM: [{ tag: 'section[data-front="abstract"]' }],
    toDOM: () => ['section', { 'data-front': 'abstract' }, 0],
  },

  heading: {
    content: 'inline*',
    group: 'block',
    defining: true,
    attrs: {
      id,
      level: { default: 1, validate: check((v) => v === 1 || v === 2 || v === 3, 'heading level') },
      /** False for one such as “Acknowledgements”, which stays without a number when the others have one. */
      numbered: flag(true),
    },
    parseDOM: [1, 2, 3, 4, 5, 6].map((level) => ({
      tag: `h${level}`,
      getAttrs: (dom) => ({ level: Math.min(level, 3), id: dom.getAttribute('data-id'), numbered: !dom.hasAttribute('data-unnumbered') }),
    })),
    toDOM: ({ attrs }) => [`h${attrs.level}`, { 'data-id': attrs.id, 'data-unnumbered': attrs.numbered ? null : '' }, 0],
  },

  quote: {
    content: 'paragraph+',
    group: 'block',
    defining: true,
    parseDOM: [{ tag: 'blockquote' }],
    toDOM: () => ['blockquote', 0],
  },

  code_block: {
    content: 'text*',
    marks: '',
    group: 'block',
    code: true,
    defining: true,
    attrs: { language: text() },
    parseDOM: [
      { tag: 'pre', preserveWhitespace: 'full', getAttrs: (dom) => ({ language: dom.getAttribute('data-language') ?? '' }) },
    ],
    toDOM: ({ attrs }) => ['pre', { 'data-language': attrs.language, spellcheck: 'false' }, ['code', 0]],
  },

  bullet_list: {
    content: 'list_item+',
    group: 'block',
    parseDOM: [{ tag: 'ul' }],
    toDOM: () => ['ul', 0],
  },
  ordered_list: {
    content: 'list_item+',
    group: 'block',
    attrs: { start: { default: 1, validate: range(0, 1e6, 'list start') } },
    parseDOM: [{ tag: 'ol', getAttrs: (dom) => ({ start: listStart(dom.getAttribute('start')) }) }],
    toDOM: ({ attrs }) => ['ol', attrs.start === 1 ? {} : { start: attrs.start }, 0],
  },
  list_item: {
    content: 'paragraph (paragraph | bullet_list | ordered_list | math_block | code_block | quote)*',
    defining: true,
    parseDOM: [{ tag: 'li' }],
    toDOM: () => ['li', 0],
  },

  math_block: {
    group: 'block',
    atom: true,
    attrs: { id, latex: text(), numbered: flag(true) },
    parseDOM: [
      {
        tag: 'div[data-math]',
        getAttrs: (dom) => ({
          latex: dom.getAttribute('data-math') ?? '',
          id: dom.getAttribute('data-id'),
          numbered: dom.getAttribute('data-numbered') !== 'false',
        }),
      },
    ],
    toDOM: ({ attrs }) => [
      'div',
      { 'data-math': attrs.latex, 'data-id': attrs.id, 'data-numbered': String(attrs.numbered) },
      `$$${attrs.latex}$$`,
    ],
  },

  figure: {
    content: 'caption',
    group: 'block',
    isolating: true,
    attrs: { id, asset: text(), alt: text(), width: { default: 70, validate: range(5, 100, 'figure width') } },
    parseDOM: [
      {
        tag: 'figure[data-asset]',
        contentElement: 'figcaption',
        getAttrs: (dom) => ({
          asset: dom.getAttribute('data-asset') ?? '',
          id: dom.getAttribute('data-id'),
          alt: dom.getAttribute('data-alt') ?? '',
          width: Math.min(100, Math.max(5, Number(dom.getAttribute('data-width')) || 70)),
        }),
      },
    ],
    toDOM: ({ attrs }) => [
      'figure',
      { 'data-asset': attrs.asset, 'data-id': attrs.id, 'data-alt': attrs.alt, 'data-width': attrs.width },
      0,
    ],
  },

  table_figure: {
    content: 'caption table',
    group: 'block',
    isolating: true,
    attrs: { id },
    parseDOM: [{ tag: 'figure[data-table]', getAttrs: (dom) => ({ id: dom.getAttribute('data-id') }) }],
    toDOM: ({ attrs }) => ['figure', { 'data-table': '', 'data-id': attrs.id }, 0],
  },
  caption: {
    content: 'inline*',
    defining: true,
    parseDOM: [{ tag: 'figcaption' }],
    toDOM: () => ['figcaption', 0],
  },
  ...tables,

  toc: {
    group: 'block',
    atom: true,
    parseDOM: [{ tag: 'nav[data-toc]' }],
    toDOM: () => ['nav', { 'data-toc': '' }],
  },
  page_break: {
    group: 'block',
    atom: true,
    parseDOM: [{ tag: 'hr' }],
    toDOM: () => ['hr'],
  },
  bibliography: {
    group: 'block',
    atom: true,
    parseDOM: [{ tag: 'section[data-bibliography]' }],
    toDOM: () => ['section', { 'data-bibliography': '' }],
  },

  text: { group: 'inline' },
  hard_break: {
    group: 'inline',
    inline: true,
    selectable: false,
    linebreakReplacement: true,
    parseDOM: [{ tag: 'br' }],
    toDOM: () => ['br'],
  },
  math_inline: {
    group: 'inline',
    inline: true,
    atom: true,
    attrs: { latex: text() },
    parseDOM: [{ tag: 'span[data-math]', getAttrs: (dom) => ({ latex: dom.getAttribute('data-math') ?? '' }) }],
    toDOM: ({ attrs }) => ['span', { 'data-math': attrs.latex }, `$${attrs.latex}$`],
  },
  cross_ref: {
    group: 'inline',
    inline: true,
    atom: true,
    attrs: { target: text(), form: { default: 'full', validate: check((v) => v === 'full' || v === 'number', 'form') } },
    parseDOM: [
      {
        tag: 'span[data-ref]',
        getAttrs: (dom) => ({
          target: dom.getAttribute('data-ref') ?? '',
          form: dom.getAttribute('data-form') === 'number' ? 'number' : 'full',
        }),
      },
    ],
    toDOM: ({ attrs }) => ['span', { 'data-ref': attrs.target, 'data-form': attrs.form }],
  },
  citation: {
    group: 'inline',
    inline: true,
    atom: true,
    attrs: {
      key: text(),
      /** The page or other place in the source, such as "12" or "ch. 3". */
      page: text(),
      /** "Newton [3]" in place of "[3]", for sentences that name the author. */
      named: flag(false),
    },
    parseDOM: [{ tag: 'span[data-cite]', getAttrs: (dom) => ({ key: dom.getAttribute('data-cite') ?? '', page: dom.getAttribute('data-page') ?? '', named: dom.hasAttribute('data-named') }) }],
    toDOM: ({ attrs }) => ['span', { 'data-cite': attrs.key, 'data-page': attrs.page || null, 'data-named': attrs.named ? '' : null }, `[${attrs.key}]`],
  },
  footnote: {
    group: 'inline',
    inline: true,
    atom: true,
    content: '(text | hard_break | math_inline | cross_ref | citation)*',
    parseDOM: [{ tag: 'span[data-footnote]' }],
    toDOM: () => ['span', { 'data-footnote': '' }, 0],
  },
};

const simple = (tag: string, ...also: string[]): MarkSpec => ({
  parseDOM: [tag, ...also].map((t) => (t.includes('=') ? { style: t } : { tag: t })),
  toDOM: () => [tag, 0],
});

const marks: Record<string, MarkSpec> = {
  link: {
    attrs: { href: { validate: check(isSafeLink, 'link') } },
    inclusive: false,
    parseDOM: [
      { tag: 'a[href]', getAttrs: (dom) => (isSafeLink(dom.getAttribute('href')) ? { href: dom.getAttribute('href') } : false) },
    ],
    toDOM: ({ attrs }) => ['a', { href: attrs.href, rel: 'noopener noreferrer' }, 0],
  },
  bold: {
    parseDOM: [
      { tag: 'strong' },
      // Google Docs wraps everything it copies in a <b> that isn't bold.
      { tag: 'b', getAttrs: (dom) => dom.style.fontWeight !== 'normal' && null },
      { style: 'font-weight', getAttrs: (value) => /^(bold(er)?|[6-9]\d{2})$/.test(value) && null },
      { style: 'font-weight=400', clearMark: (mark) => mark.type.name === 'bold' },
      { style: 'font-weight=normal', clearMark: (mark) => mark.type.name === 'bold' },
    ],
    toDOM: () => ['strong', 0],
  },
  italic: simple('em', 'i', 'font-style=italic'),
  underline: simple('u', 'text-decoration=underline'),
  smallcaps: {
    parseDOM: [{ tag: 'span.small-caps' }, { style: 'font-variant=small-caps' }, { style: 'font-variant-caps=small-caps' }],
    toDOM: () => ['span', { class: 'small-caps' }, 0],
  },
  superscript: { ...simple('sup', 'vertical-align=super'), excludes: 'superscript subscript' },
  subscript: { ...simple('sub', 'vertical-align=sub'), excludes: 'superscript subscript' },
  code: simple('code'),
};

export const schema = new Schema({ nodes, marks });

/** Elements that carry an id, so they can be numbered and referred to. */
export const hasId = (node: Node): boolean => node.type.spec.attrs !== undefined && 'id' in node.type.spec.attrs;
