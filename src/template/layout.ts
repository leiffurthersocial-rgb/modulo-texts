import { FONTS, MARGINS, PAPERS, type DocumentSettings } from '../schema/settings';

interface Heading {
  size: number;
  above: number;
  below: number;
  italic: boolean;
}

/**
 * Every size and distance of a document. The PDF template and the editor's page both read this table,
 * so they can't drift apart. Lengths are in multiples of the body size unless the name says otherwise.
 */
export interface Layout {
  font: string;
  fontSizePt: number;
  lineHeight: number;
  paper: { widthMm: number; heightMm: number };
  margin: { xMm: number; yMm: number };
  justify: boolean;
  /** Paragraphs are told apart either by an indent or by a gap. */
  paragraph: { indent: number; gap: number };
  /** Distance around figures, tables, equations, lists and quotes. */
  blockGap: number;
  front: {
    align: 'center' | 'left';
    title: { size: number; lineHeight: number };
    subtitle: { size: number };
    abstract: { size: number; inset: number };
    gap: number;
    after: number;
  };
  headings: [Heading, Heading, Heading];
  captionSize: number;
  codeSize: number;
  footnoteSize: number;
}

const TEMPLATES = {
  paper: {
    justify: true,
    paragraph: { indent: 1.3, gap: 0 },
    blockGap: 1.1,
    front: {
      align: 'center',
      title: { size: 1.72, lineHeight: 1.22 },
      subtitle: { size: 1.18 },
      abstract: { size: 0.92, inset: 2.6 },
      gap: 0.75,
      after: 2.2,
    },
    headings: [
      { size: 1.28, above: 1.9, below: 0.75, italic: false },
      { size: 1.1, above: 1.55, below: 0.6, italic: false },
      { size: 1, above: 1.3, below: 0.45, italic: true },
    ],
  },
  report: {
    justify: false,
    paragraph: { indent: 0, gap: 0.8 },
    blockGap: 1.25,
    front: {
      align: 'left',
      title: { size: 2.5, lineHeight: 1.12 },
      subtitle: { size: 1.35 },
      abstract: { size: 1, inset: 0 },
      gap: 0.7,
      after: 2.8,
    },
    headings: [
      { size: 1.62, above: 2.5, below: 0.8, italic: false },
      { size: 1.25, above: 1.9, below: 0.6, italic: false },
      { size: 1.04, above: 1.5, below: 0.4, italic: false },
    ],
  },
} as const;

export function layoutFor(settings: DocumentSettings): Layout {
  const paper = PAPERS[settings.paper];
  const margin = MARGINS[settings.margins];
  const template = TEMPLATES[settings.template];
  return {
    ...template,
    headings: [...template.headings],
    font: FONTS[settings.font].name,
    fontSizePt: settings.fontSize,
    lineHeight: settings.lineSpacing,
    paper: { widthMm: paper.width, heightMm: paper.height },
    margin: { xMm: margin.x, yMm: margin.y },
    captionSize: 0.9,
    codeSize: 0.82,
    footnoteSize: 0.84,
  };
}
