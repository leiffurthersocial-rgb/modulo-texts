import { describe, expect, test } from 'vitest';
import { doc, equation, figure, footnote, h, math, n, p, ref, t, table } from './build';
import { ModuloDocumentError, documentTitle, emptyDocument, parseDocument, serializeDocument } from './document';
import { schema } from './schema';
import { DEFAULT_SETTINGS, FORMATS, formatOf, normalizeSettings, type Format } from './settings';

const everything = doc(
  n('title', null, 'On ', math('x^2')),
  n('subtitle', null, 'A subtitle'),
  n('authors', null, 'Ada, Emmy'),
  n('affiliation', null, 'ETH'),
  n('abstract', null, p('Short.')),
  n('toc', null),
  h(1, 'h1', 'Intro'),
  p('See ', ref('eq1'), t('bold', 'bold'), footnote('Note ', math('y')), n('hard_break', null), 'x'),
  n('quote', null, p('Said.')),
  n('code_block', { language: 'python' }, 'print(1)'),
  n('bullet_list', null, n('list_item', null, p('a'), n('ordered_list', { start: 3 }, n('list_item', null, p('b'))))),
  equation('eq1', 'a=b'),
  figure('f1', 'img', 'A figure'),
  table('t1', 'Values', [['a', 'b'], ['1', '2']]),
  n('page_break', null),
);

describe('document structure', () => {
  test('a document with every element is valid', () => {
    expect(() => everything.check()).not.toThrow();
  });

  test.each([
    ['two titles', () => doc(n('title', null), n('title', null), p())],
    ['a title after text', () => doc(p('x'), n('title', null))],
    ['a document without any text block', () => doc(n('title', null))],
    ['a heading inside a list item', () => doc(n('bullet_list', null, n('list_item', null, h(1, null, 'x'))))],
    ['a footnote inside a footnote', () => doc(p(footnote(footnote('x'))))],
    ['an unsafe link', () => doc(p(t('x', schema.mark('link', { href: 'javascript:alert(1)' }))))],
    ['a heading level that does not exist', () => doc(h(9, null, 'x'))],
  ])('%s is rejected', (_name, build) => {
    expect(() => build().check()).toThrow();
  });
});

describe('saving and loading', () => {
  const settings = { ...DEFAULT_SETTINGS, template: 'report' as const, fontSize: 12 };

  test('every element survives a round trip through JSON', () => {
    const saved = JSON.parse(JSON.stringify(serializeDocument({ body: everything, settings, bibliography: '@a{b}' })));
    const loaded = parseDocument(saved);
    expect(loaded.body.eq(everything)).toBe(true);
    expect(loaded.settings).toEqual(settings);
    expect(loaded.bibliography).toBe('@a{b}');
  });

  test('a new document is valid and starts with an empty title', () => {
    const { body } = emptyDocument();
    body.check();
    expect(body.firstChild!.type.name).toBe('title');
  });

  test.each([
    ['nothing', null],
    ['the wrong shape', { schemaVersion: 1 }],
    ['an unknown element', { schemaVersion: 1, settings: {}, body: { type: 'doc', content: [{ type: 'video' }] } }],
    ['an invalid structure', { schemaVersion: 1, settings: {}, body: { type: 'doc', content: [] } }],
  ])('%s is refused with a clear error', (_name, value) => {
    expect(() => parseDocument(value)).toThrow(ModuloDocumentError);
  });

  test('a file from a newer version says so', () => {
    const saved = { ...serializeDocument(emptyDocument()), schemaVersion: 99 };
    expect(() => parseDocument(saved)).toThrow(/newer version/);
  });

  test('older documents keep the look they had', () => {
    expect(normalizeSettings({ template: 'report' })).toMatchObject({ justify: false, paragraphs: 'gap', columns: 1, lineNumbers: false });
    expect(normalizeSettings({ template: 'paper' })).toMatchObject({ justify: true, paragraphs: 'indent' });
  });

  test('a ready-made look is recognised until something of it changes', () => {
    for (const format of Object.keys(FORMATS) as Format[]) {
      const settings = normalizeSettings({ ...DEFAULT_SETTINGS, ...FORMATS[format].settings, language: 'fr' });
      expect(formatOf(settings)).toBe(format);
      expect(formatOf({ ...settings, fontSize: 13 })).toBeNull();
    }
  });

  test('bad settings fall back to sensible ones', () => {
    expect(normalizeSettings({ fontSize: 900, font: 'Comic Sans', paper: 'a4', margins: null })).toEqual({
      ...DEFAULT_SETTINGS,
      fontSize: 14,
    });
  });
});

test('a document is called by its title, or its first words', () => {
  expect(documentTitle(doc(n('title', null, 'Hello'), p('x')))).toBe('Hello');
  expect(documentTitle(doc(n('title', null), p(), p('First words here')))).toBe('First words here');
  expect(documentTitle(doc(p()))).toBe('');
});
