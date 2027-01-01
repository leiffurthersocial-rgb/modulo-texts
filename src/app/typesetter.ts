import type { Node } from 'prosemirror-model';
import { createTypstClient, type TypstClient } from '../export/typst';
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

/** Writing the PDF fonts don't cover. It would print as empty boxes. */
const UNSUPPORTED = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\p{Script=Arabic}\p{Script=Hebrew}\p{Script=Thai}\p{Script=Devanagari}\p{Extended_Pictographic}]/u;

export function pdfNotes(body: Node, warnings: ExportWarning[], broken: { latex: string }[]): string[] {
  const notes: string[] = [];
  const count = (kind: ExportWarning['kind']) => warnings.filter((w) => w.kind === kind).length;
  const plural = (n: number, one: string, many: string) => (n === 1 ? one : many.replace('#', String(n)));
  const references = count('missing-reference');
  const images = count('missing-image');
  if (references) notes.push(plural(references, 'One cross-reference points to something that was deleted. It prints as “??”.', '# cross-references point to things that were deleted. They print as “??”.'));
  if (images) notes.push(plural(images, 'One image is missing. A frame is printed instead.', '# images are missing. Frames are printed instead.'));
  for (const { latex } of broken) notes.push(`This formula can’t be typeset and prints as its source: ${latex.length > 60 ? `${latex.slice(0, 59)}…` : latex}`);
  const text = UNSUPPORTED.exec(body.textContent)?.[0];
  if (text) notes.push(`The PDF fonts have no emoji or Asian, Arabic or Hebrew letters. “${text}” will be missing.`);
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
    return { pdf: result.pdf, notes: pdfNotes(document.body, warnings, result.broken) };
  }

  stop(): void {
    this.client?.dispose();
    this.client = null;
  }
}
