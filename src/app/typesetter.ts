import type { Node } from 'prosemirror-model';
import { createTypstClient, type TypstClient } from '../export/typst';
import type { Typeset } from '../export/typst/engine';
import type { ExportWarning } from '../export/typst/serialize';
import { toTypst } from '../export/typst/serialize';
import type { ModuloDocument } from '../schema/document';
import type { Store, StoredAsset } from '../storage/store';

export interface PdfResult {
  pdf: Uint8Array<ArrayBuffer>;
  /** Things to check before sending the PDF to someone, in words for people. */
  notes: string[];
}

export function usedAssets(body: Node): string[] {
  const ids = new Set<string>();
  body.descendants((node) => {
    if (node.type.name === 'figure' && node.attrs.asset) ids.add(String(node.attrs.asset));
  });
  return [...ids];
}

type Outcome = Pick<Typeset, 'broken' | 'badImages' | 'missing' | 'small'>;

export function pdfNotes(warnings: ExportWarning[], { broken, badImages, missing, small }: Outcome): string[] {
  const notes: string[] = [];
  const count = (kind: ExportWarning['kind']) => warnings.filter((w) => w.kind === kind).length;
  const plural = (n: number, one: string, many: string) => (n === 1 ? one : many.replace('#', String(n)));
  const references = count('missing-reference');
  const images = count('missing-image');
  if (references) notes.push(plural(references, 'One cross-reference points to something that was deleted. It prints as “??”.', '# cross-references point to things that were deleted. They print as “??”.'));
  if (images) notes.push(plural(images, 'One image is missing. A frame is printed instead.', '# images are missing. Frames are printed instead.'));
  const unknown = warnings.filter((w) => w.kind === 'missing-source').map((w) => w.detail);
  if (unknown.length) notes.push(`Not in your list of sources: ${unknown.join(', ')}. Add ${unknown.length === 1 ? 'it' : 'them'} under Sources.`);
  if (count('no-bibliography')) notes.push('You cite sources, but the document has no list of sources. Insert one at the end.');
  const unnumbered = count('reference-without-number');
  if (unnumbered) notes.push(plural(unnumbered, 'One cross-reference points to something without a number. It prints as “??”.', '# cross-references point to things without a number. They print as “??”.'));
  if (badImages) notes.push(plural(badImages, 'One image is damaged. A frame is printed instead.', '# images are damaged. Frames are printed instead.'));
  if (small.equation) notes.push(plural(small.equation, 'One equation is too large for the page and prints very small. Split it into several lines.', '# equations are too large for the page and print very small. Split them into several lines.'));
  if (small.table) notes.push(plural(small.table, 'One table is too wide for the page and prints very small. Use fewer columns.', '# tables are too wide for the page and print very small. Use fewer columns.'));
  for (const latex of [...warnings.filter((w) => w.kind === 'formula').map((w) => w.detail), ...broken.map((b) => b.latex)]) notes.push(`This formula can’t be typeset and prints as its source: ${latex.length > 60 ? `${latex.slice(0, 59)}…` : latex}`);
  if (missing.length) {
    const shown = missing.slice(0, 8).join(' ');
    notes.push(`The PDF fonts don’t have ${missing.length === 1 ? `the character “${shown}”. It` : `these characters: ${shown}${missing.length > 8 ? ' and others' : ''}. They`} will be missing. Emoji and Asian, Arabic or Hebrew letters can’t be printed.`);
  }
  return notes;
}

/** Makes PDFs of a document. Starts the engine when first needed and can stop it to free memory. */
export class Typesetter {
  private client: TypstClient | null = null;
  constructor(private readonly store: Store) {}

  /** Resolves to null when a newer request has replaced this one. */
  async make(document: ModuloDocument): Promise<PdfResult | null> {
    const assets = await this.store.assets(usedAssets(document.body));
    const { warnings, ...request } = toTypst(document, assets as Map<string, StoredAsset>);
    this.client ??= createTypstClient();
    const result = await this.client.compile({ ...request, font: document.settings.font });
    if (result.status === 'superseded') return null;
    if (result.status === 'error') throw new Error(result.message);
    return { pdf: result.pdf, notes: pdfNotes(warnings, result) };
  }

  stop(): void {
    this.client?.dispose();
    this.client = null;
  }
}
