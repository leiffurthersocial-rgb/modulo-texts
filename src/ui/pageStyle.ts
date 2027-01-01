import type { CSSProperties } from 'react';
import type { Layout } from '../template/layout';

/** The same sizes the PDF uses, as CSS. The page on screen is built from nothing else. */
export function pageStyle(layout: Layout, zoom: number): CSSProperties {
  const headings = Object.fromEntries(
    layout.headings.flatMap(({ size, above, below, italic }, i) => [
      [`--h${i + 1}-size`, size], [`--h${i + 1}-above`, above], [`--h${i + 1}-below`, below], [`--h${i + 1}-style`, italic ? 'italic' : 'normal'],
    ]),
  );
  return {
    '--unit': `${layout.fontSizePt * zoom}pt`,
    '--document-font': `"${layout.font}"`,
    '--line': layout.lineHeight,
    '--paper-width': `${layout.paper.widthMm * zoom}mm`,
    '--margin-x': `${layout.margin.xMm * zoom}mm`,
    '--margin-y': `${layout.margin.yMm * zoom}mm`,
    '--indent': `${layout.paragraph.indent}em`,
    '--paragraph-gap': layout.paragraph.gap,
    '--block-gap': layout.blockGap,
    '--front-align': layout.front.align,
    '--front-italic': layout.front.align === 'center' ? 'italic' : 'normal',
    '--title-size': layout.front.title.size,
    '--title-line': layout.front.title.lineHeight,
    '--subtitle-size': layout.front.subtitle.size,
    '--abstract-size': layout.front.abstract.size,
    '--abstract-inset': `${layout.front.abstract.inset}em`,
    '--front-gap': layout.front.gap,
    '--front-after': layout.front.after,
    '--caption-size': layout.captionSize,
    '--code-size': layout.codeSize,
    ...headings,
  } as CSSProperties;
}
