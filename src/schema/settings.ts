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
  'en-GB': 'English (UK)',
  'en-US': 'English (US)',
  'de-CH': 'Deutsch (Schweiz)',
  'de-DE': 'Deutsch (Deutschland)',
  fr: 'Français',
  it: 'Italiano',
} as const;

export const CITATION_STYLES = { numeric: 'Numbers, [1]', 'author-year': 'Author and year, (Noether, 1918)' } as const;
export const TEMPLATES = { paper: 'Paper', report: 'Report' } as const;
export const FONT_SIZES = [10, 10.5, 11, 12, 13, 14] as const;
export const LINE_SPACINGS = [1.2, 1.35, 1.5, 1.75, 2] as const;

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
  runningHeader: true,
  pageNumbers: true,
};

/** What changes when a template is chosen. Everything stays adjustable afterwards. */
export const TEMPLATE_SETTINGS: Record<DocumentSettings['template'], Partial<DocumentSettings>> = {
  paper: { font: 'libertinus', fontSize: 11, lineSpacing: 1.35, margins: 'normal', numberHeadings: true },
  report: { font: 'source-serif', fontSize: 10.5, lineSpacing: 1.5, margins: 'wide', numberHeadings: true },
};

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
  return {
    template: oneOf(TEMPLATES, 'template', d.template),
    font: oneOf(FONTS, 'font', d.font),
    fontSize: between('fontSize', 9, 14, d.fontSize),
    lineSpacing: between('lineSpacing', 1, 2.5, d.lineSpacing),
    margins: oneOf(MARGINS, 'margins', d.margins),
    paper: oneOf(PAPERS, 'paper', d.paper),
    language: oneOf(LANGUAGES, 'language', d.language),
    citationStyle: oneOf(CITATION_STYLES, 'citationStyle', d.citationStyle),
    numberHeadings: flag('numberHeadings', d.numberHeadings),
    runningHeader: flag('runningHeader', d.runningHeader),
    pageNumbers: flag('pageNumbers', d.pageNumbers),
  };
}
