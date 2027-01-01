import type { DocumentSettings } from '../../schema/settings';

const COMMON = ['NewCMMath-Regular.otf', 'DejaVuSansMono.ttf'];
const family = (name: string, extension: string) =>
  ['Regular', 'Bold', 'Italic', 'BoldItalic'].map((style) => `${name}-${style}.${extension}`);

/** Files the PDF engine needs for each document font, inside public/fonts. */
export const FONT_FILES: Record<DocumentSettings['font'], string[]> = {
  libertinus: [...family('LibertinusSerif', 'otf'), ...COMMON],
  stix: [...family('STIXTwoText', 'ttf'), ...COMMON],
  'source-serif': [...family('SourceSerif4', 'otf'), ...COMMON],
  'source-sans': [...family('SourceSans3', 'otf'), ...COMMON],
};
