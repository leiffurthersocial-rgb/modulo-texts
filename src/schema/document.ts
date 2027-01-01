import type { Node } from 'prosemirror-model';
import { schema } from './schema';
import { DEFAULT_SETTINGS, normalizeSettings, type DocumentSettings } from './settings';
import { t } from '../i18n';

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
    throw new ModuloDocumentError(t('This is not a Modulo document.'));
  }
  if (typeof value.schemaVersion !== 'number' || value.schemaVersion > SCHEMA_VERSION) {
    throw new ModuloDocumentError(t('This document was made with a newer version of Modulo Texts. Reload the app to update it.'));
  }
  let body: Node;
  try {
    body = schema.nodeFromJSON(value.body);
    if (body.type !== schema.topNodeType) throw new RangeError('not a document');
    body.check();
  } catch (error) {
    throw new ModuloDocumentError(t('The document is damaged: {reason}', { reason: error instanceof Error ? error.message : String(error) }));
  }
  return {
    body,
    settings: normalizeSettings('settings' in value ? value.settings : null),
    bibliography: 'bibliography' in value && typeof value.bibliography === 'string' ? value.bibliography : '',
  };
}

/** The text of a node as a person would read it: formulas as their source, footnotes left out. */
export function plainText(node: Node): string {
  let text = '';
  node.descendants((child, _pos, parent) => {
    if (child.isText) text += child.text;
    else if (child.type.name === 'math_inline') text += String(child.attrs.latex);
    else if (child.type.name === 'hard_break') text += ' ';
    else if (child.isBlock && text && parent?.firstChild !== child) text += ' ';
    return child.type.name !== 'footnote';
  });
  return text;
}

export interface TextPart {
  text: string;
  math: boolean;
}

/** A line of text with its formulas kept apart, for showing it somewhere else. */
export function textParts(node: Node): TextPart[] {
  const parts: TextPart[] = [];
  node.forEach((child) => {
    const math = child.type.name === 'math_inline';
    const text = child.isText ? child.text! : math ? String(child.attrs.latex) : child.type.name === 'hard_break' ? ' ' : '';
    const last = parts.at(-1);
    if (last && !last.math && !math) last.text += text;
    else if (text) parts.push({ text, math });
  });
  return parts;
}

export function documentTitle(body: Node): string {
  let found = '';
  body.forEach((node) => {
    if (!found && (node.isTextblock || node.type.name === 'abstract')) found = plainText(node).trim();
  });
  return found.length > 80 ? `${found.slice(0, 79).trimEnd()}…` : found;
}
