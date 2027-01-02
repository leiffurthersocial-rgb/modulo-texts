import type { SavedDocument } from '../schema/document';

interface Saved {
  type?: string;
  text?: string;
  content?: Saved[];
}

/** The same document, with a few words behind its title, so that both can be told apart in the list. */
export function asCopy(saved: SavedDocument, note: string): SavedDocument {
  const body = structuredClone(saved.body) as Saved;
  const title = body.content?.find(({ type }) => type === 'title');
  // Without a title, the list shows the first words of the text, which are not ours to change.
  if (title?.content?.length) title.content.push({ type: 'text', text: ` (${note})` });
  return { ...saved, body };
}
