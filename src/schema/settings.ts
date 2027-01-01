export const FONTS = {
  libertinus: { name: 'Libertinus Serif', generic: 'serif' },
  stix: { name: 'STIX Two Text', generic: 'serif' },
  'source-serif': { name: 'Source Serif 4', generic: 'serif' },
  'source-sans': { name: 'Source Sans 3', generic: 'sans-serif' },
} as const;

/** Sizes in millimetres. */
export const PAPERS = {
  a4: { name: 'A4', width: 210, height: 297 },
  'us-letter': { name: 'US Letter', width: 215.9, height: 279.4 },
} as const;

/** Side and top/bottom margins in millimetres. */
export const MARGINS = {
  narrow: { name: 'Narrow', x: 20, y: 22 },
  normal: { name: 'Normal', x: 27, y: 28 },
  wide: { name: 'Wide', x: 36, y: 34 },
} as const;

export const LANGUAGES = {
  'en-GB': 'English',
  'de-DE': 'Deutsch',
  fr: 'Français',
} as const;

export const CITATION_STYLES = { numeric: 'Numbers, [1]', 'author-year': 'Author and year, (Noether, 1918)' } as const;
export const TEMPLATES = { paper: 'Paper', report: 'Report' } as const;
/** How paragraphs are told apart. */
export const PARAGRAPHS = { indent: 'Indent', gap: 'Gap' } as const;
export const FONT_SIZES = [9, 10, 10.5, 11, 12, 13, 14] as const;


export interface DocumentSettings {
  template: keyof typeof TEMPLATES;
  font: keyof typeof FONTS;
  fontSize: number;
  lineSpacing: number;
  margins: keyof typeof MARGINS;
  paper: keyof typeof PAPERS;
  language: keyof typeof LANGUAGES;
  citationStyle: keyof typeof CITATION_STYLES;
  numberHeadings: boolean;
  /** Columns in the PDF. On screen there is always one. */
  columns: 1 | 2;
  justify: boolean;
  paragraphs: keyof typeof PARAGRAPHS;
  /** A number beside every line, for reviewers. */
  lineNumbers: boolean;
  /** Title, authors and abstract on a page of their own. */
  titlePage: boolean;
  runningHeader: boolean;
  pageNumbers: boolean;
}

export const DEFAULT_SETTINGS: DocumentSettings = {
  template: 'paper',
  font: 'libertinus',
  fontSize: 11,
  lineSpacing: 1.35,
  margins: 'normal',
  paper: 'a4',
  language: 'en-GB',
  citationStyle: 'numeric',
  numberHeadings: true,
  columns: 1,
  justify: true,
  paragraphs: 'gap',
  lineNumbers: false,
  titlePage: false,
  runningHeader: true,
  pageNumbers: true,
};

type Look = Required<Pick<DocumentSettings, 'template' | 'font' | 'fontSize' | 'lineSpacing' | 'margins' | 'numberHeadings' | 'columns' | 'justify' | 'paragraphs' | 'lineNumbers' | 'titlePage'>>;
const article: Look = {
  template: 'paper', font: 'libertinus', fontSize: 11, lineSpacing: 1.35, margins: 'normal', numberHeadings: true,
  columns: 1, justify: true, paragraphs: 'gap', lineNumbers: false, titlePage: false,
};

/** Ready-made looks. Everything stays adjustable afterwards, and the text never changes. */
export const FORMATS = {
  paper: { name: 'Paper', about: 'A classic article', settings: article },
  journal: { name: 'Journal', about: 'Two columns, compact', settings: { ...article, font: 'stix', fontSize: 10, lineSpacing: 1.2, margins: 'narrow', columns: 2, paragraphs: 'indent' } },
  manuscript: { name: 'Manuscript', about: 'For reviewers: double spacing, line numbers', settings: { ...article, font: 'stix', fontSize: 12, lineSpacing: 2, justify: false, lineNumbers: true } },
  report: { name: 'Report', about: 'Airy, with large headings', settings: { ...article, template: 'report', font: 'source-serif', fontSize: 10.5, lineSpacing: 1.5, margins: 'wide', justify: false, paragraphs: 'gap' } },
  thesis: { name: 'Thesis', about: 'With a title page', settings: { ...article, fontSize: 12, lineSpacing: 1.5, margins: 'wide', titlePage: true } },
} as const satisfies Record<string, { name: string; about: string; settings: Look }>;
export type Format = keyof typeof FORMATS;

/** Which ready-made look a document has, if nothing of it was changed. */
export const formatOf = (settings: DocumentSettings): Format | null =>
  (Object.keys(FORMATS) as Format[]).find((format) =>
    Object.entries(FORMATS[format].settings).every(([key, value]) => settings[key as keyof DocumentSettings] === value)) ?? null;

/** The language closest to a code such as "de-CH", which older documents and devices have. */
export function closestLanguage(code: unknown): keyof typeof LANGUAGES | null {
  if (typeof code !== 'string') return null;
  const start = code.slice(0, 2).toLowerCase();
  return start === 'en' ? 'en-GB' : start === 'de' ? 'de-DE' : start === 'fr' ? 'fr' : null;
}

/** Turns anything into valid settings. Unknown values fall back to the defaults. */
export function normalizeSettings(value: unknown): DocumentSettings {
  const given = (typeof value === 'object' && value !== null ? value : {}) as Record<string, unknown>;
  const d = DEFAULT_SETTINGS;
  const oneOf = <T extends object>(options: T, key: keyof DocumentSettings, fallback: keyof T): keyof T =>
    typeof given[key] === 'string' && Object.hasOwn(options, given[key]) ? (given[key] as keyof T) : fallback;
  const between = (key: keyof DocumentSettings, low: number, high: number, fallback: number) =>
    typeof given[key] === 'number' && Number.isFinite(given[key]) ? Math.min(high, Math.max(low, given[key])) : fallback;
  const flag = (key: keyof DocumentSettings, fallback: boolean) =>
    typeof given[key] === 'boolean' ? given[key] : fallback;
  const template = oneOf(TEMPLATES, 'template', d.template);
  const looks = FORMATS[template].settings;
  return {
    template,
    font: oneOf(FONTS, 'font', d.font),
    fontSize: between('fontSize', 9, 14, d.fontSize),
    lineSpacing: between('lineSpacing', 1, 2.5, d.lineSpacing),
    margins: oneOf(MARGINS, 'margins', d.margins),
    paper: oneOf(PAPERS, 'paper', d.paper),
    language: closestLanguage(given.language) ?? d.language,
    citationStyle: oneOf(CITATION_STYLES, 'citationStyle', d.citationStyle),
    numberHeadings: flag('numberHeadings', d.numberHeadings),
    columns: given.columns === 2 ? 2 : 1,
    justify: flag('justify', looks.justify),
    paragraphs: oneOf(PARAGRAPHS, 'paragraphs', looks.paragraphs),
    lineNumbers: flag('lineNumbers', d.lineNumbers),
    titlePage: flag('titlePage', d.titlePage),
    runningHeader: flag('runningHeader', d.runningHeader),
    pageNumbers: flag('pageNumbers', d.pageNumbers),
  };
}
