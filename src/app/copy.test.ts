import { expect, test } from 'vitest';
import { doc, n, p, t } from '../schema/build';
import { parseDocument, serializeDocument } from '../schema/document';
import { DEFAULT_SETTINGS } from '../schema/settings';
import { asCopy } from './copy';

const copy = (body: ReturnType<typeof doc>) => parseDocument(asCopy(serializeDocument({ body, settings: DEFAULT_SETTINGS, bibliography: '' }), 'copy')).body;

test('a copy says so in its title, and is otherwise the same', () => {
  const made = copy(doc(n('title', null, 'On ', t('air', 'italic')), p('x')));
  expect(made.toString()).toBe('doc(title("On ", italic("air"), " (copy)"), paragraph("x"))');
  const untitled = doc(n('title', null), p('x'));
  expect(copy(untitled).eq(untitled)).toBe(true);
});
