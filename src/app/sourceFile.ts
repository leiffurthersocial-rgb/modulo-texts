import { strToU8, zipSync } from 'fflate';
import type { ExportAsset } from '../export/images';
import { documentTitle, type ModuloDocument } from '../schema/document';
import { fileName } from '../storage/files';

/** A document as LaTeX or Markdown: one text file, or a zip when there are pictures. */
export async function sourceFile(document: ModuloDocument, format: 'latex' | 'markdown', assets: ReadonlyMap<string, ExportAsset>): Promise<{ file: File; notes: string[] }> {
  const { source, files, notes } = format === 'latex'
    ? (await import('../export/latex')).toLatex(document, assets)
    : (await import('../export/markdown')).toMarkdown(document, assets);
  const title = documentTitle(document.body);
  const name = fileName(title, format === 'latex' ? 'tex' : 'md');
  if (files.size === 0) return { file: new File([source], name, { type: 'text/plain' }), notes };
  const zip = new Uint8Array(zipSync({ [name]: strToU8(source), ...Object.fromEntries(files) }));
  return { file: new File([zip], fileName(`${title || 'Untitled'} ${format === 'latex' ? 'LaTeX' : 'Markdown'}`, 'zip'), { type: 'application/zip' }), notes };
}
