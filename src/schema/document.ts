import type { Node } from 'prosemirror-model';
import { schema } from './schema';
import { DEFAULT_SETTINGS, normalizeSettings, type DocumentSettings } from './settings';

export const SCHEMA_VERSION = 1;

/** Everything that makes up a document, except its images. */
export interface ModuloDocument {
  body: Node;
  settings: DocumentSettings;
  /** BibTeX source for the document's citations. */
  bibliography: string;
}

export interface SavedDocument {
  schemaVersion: number;
  settings: DocumentSettings;
  bibliography: string;
  body: unknown;
}

export class ModuloDocumentError extends Error {}

export function emptyDocument(settings: DocumentSettings = DEFAULT_SETTINGS): ModuloDocument {
  return { body: schema.node('doc', null, [schema.node('title'), schema.node('paragraph')]), settings, bibliography: '' };
}

export function serializeDocument({ body, settings, bibliography }: ModuloDocument): SavedDocument {
  return { schemaVersion: SCHEMA_VERSION, settings, bibliography, body: body.toJSON() as unknown };
}

/**
 * Reads a saved document and checks it completely. Older versions would be converted here; version 1
 * is the first, so there is nothing to convert yet.
 */
export function parseDocument(value: unknown): ModuloDocument {
  if (typeof value !== 'object' || value === null || !('body' in value) || !('schemaVersion' in value)) {
    throw new ModuloDocumentError('This is not a Modulo document.');
  }
  if (typeof value.schemaVersion !== 'number' || value.schemaVersion > SCHEMA_VERSION) {
    throw new ModuloDocumentError('This document was made with a newer version of Modulo Texts. Reload the app to update it.');
  }
  let body: Node;
  try {
    body = schema.nodeFromJSON(value.body);
    if (body.type !== schema.topNodeType) throw new RangeError('not a document');
    body.check();
  } catch (error) {
    throw new ModuloDocumentError(`The document is damaged: ${error instanceof Error ? error.message : String(error)}`);
  }
  return {
    body,
    settings: normalizeSettings('settings' in value ? value.settings : null),
    bibliography: 'bibliography' in value && typeof value.bibliography === 'string' ? value.bibliography : '',
  };
}

/** The text of a node as a person would read it, with formulas as their source. */
export function plainText(node: Node): string {
  return node.textBetween(0, node.content.size, ' ', (leaf) =>
    leaf.type.name === 'math_inline' ? String(leaf.attrs.latex) : leaf.type.name === 'hard_break' ? ' ' : '',
  );
}

export function documentTitle(body: Node): string {
  let found = '';
  body.forEach((node) => {
    if (!found && (node.isTextblock || node.type.name === 'abstract')) found = plainText(node).trim();
  });
  return found.length > 80 ? `${found.slice(0, 79).trimEnd()}…` : found;
}
