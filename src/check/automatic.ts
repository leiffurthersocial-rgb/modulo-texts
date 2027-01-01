import { openDB } from 'idb';
import { importImage } from '../app/images';
import { Typesetter, usedAssets } from '../app/typesetter';
import { lookUpDoi } from '../citations/doi';
import { setStyle, toggleList } from '../editor/commands';
import { ModuloEditor } from '../editor/editor';
import { insertBlock, insertFootnote, insertTable } from '../editor/insert';
import { editorKeys } from '../editor/keymap';
import { ENGINE_URLS } from '../export/typst/urls';
import { openFile } from '../import/open';
import { renderMath } from '../math/render';
import { doc, equation, h, math, n, p } from '../schema/build';
import { parseDocument, serializeDocument, type ModuloDocument } from '../schema/document';
import { sampleBody } from '../schema/sample';
import { DEFAULT_SETTINGS, FONTS, FORMATS } from '../schema/settings';
import { identify, writeDocumentFile } from '../storage/files';
import { readPng } from '../storage/png';
import { Store } from '../storage/store';
import { layoutFor } from '../template/layout';
import { pageStyle } from '../ui/pageStyle';
import { drawPage } from './drawPage';
import { redo, undo } from 'prosemirror-history';
import { Selection, TextSelection } from 'prosemirror-state';

export interface Result {
  /** "note": nothing is wrong, but the check could not be made here or the answer is worth reading. */
  status: 'passed' | 'note' | 'failed';
  text: string;
}
export interface Check {
  name: string;
  run: (place: HTMLElement) => Promise<string | Result>;
}

function need(condition: unknown, what: string): asserts condition {
  if (!condition) throw new Error(what);
}
const note = (text: string): Result => ({ status: 'note', text });
const kb = (bytes: number) => `${Math.round(bytes / 1024)} KB`;
const frame = () => new Promise<number>(requestAnimationFrame);
const middle = (values: number[]) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)]!;

/** The real editor on a page of its own. What it saves goes nowhere. */
async function withEditor<T>(place: HTMLElement, body: ModuloDocument['body'], work: (editor: ModuloEditor) => T | Promise<T>): Promise<T> {
  const sheet = document.createElement('div');
  sheet.className = 'sheet';
  for (const [name, value] of Object.entries(pageStyle(layoutFor(DEFAULT_SETTINGS), 0.6))) sheet.style.setProperty(name, String(value));
  place.replaceChildren(sheet);
  const editor = new ModuloEditor({ place: sheet, body, settings: DEFAULT_SETTINGS, images: () => Promise.resolve(null), onImages: () => {}, onChange: () => {}, onNotice: () => {} });
  try {
    return await work(editor);
  } finally {
    editor.destroy();
    place.replaceChildren();
  }
}

const WORDS = 'The period of a pendulum grows with its swing, and every clock that depends on it falls behind a little each day. ';
const longBody = () => doc(n('title', null, 'A long document'), ...Array.from({ length: 300 }, (_, i) => (i % 12 === 0 ? h(1, null, `Section ${i / 12 + 1}`) : i % 7 === 0 ? equation(null, 'T = 2\\pi\\sqrt{\\frac{\\ell}{g}}') : p(WORDS.repeat(4), math('x_0^2'), ' follows.'))));

async function drawing(width: number, height: number, photo: boolean): Promise<Blob> {
  const canvas = document.createElement('canvas');
  [canvas.width, canvas.height] = [width, height];
  const context = canvas.getContext('2d')!;
  const image = context.createImageData(width, height);
  for (let i = 0; i < image.data.length; i += 4) {
    const [x, y] = [(i / 4) % width, Math.floor(i / 4 / width)];
    const grain = (Math.sin(i * 12.9898) * 43758.5453) % 6;
    image.data.set(photo ? [(x * 200) / width + grain, (y * 180) / height + grain, 90 + grain, 255] : (x >> 4) % 5 ? [255, 255, 255, 255] : [20, 90, 60, 255], i);
  }
  context.putImageData(image, 0, 0);
  const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/png'));
  need(blob, 'The browser can’t make a picture');
  return blob;
}

async function storage(): Promise<Result | string> {
  const open = () => openDB('modulo-check', 1, { upgrade: (db) => void db.createObjectStore('things') });
  const bytes = new Uint8Array(5_000_000).map((_, i) => (i * 7919) & 255);
  let db = await open();
  const since = (await db.get('things', 'since')) as number | undefined;
  if (!since) await db.put('things', Date.now(), 'since');
  const start = performance.now();
  await db.put('things', bytes, 'bytes');
  db.close();
  db = await open();
  const back = (await db.get('things', 'bytes')) as Uint8Array;
  const ms = Math.round(performance.now() - start);
  await db.delete('things', 'bytes');
  db.close();
  need(back.length === bytes.length && back.every((byte, i) => byte === bytes[i]), 'What was read is not what was written');
  const kept = since ? `Kept since ${new Date(since).toLocaleString()}.` : 'First visit: run this again on another day to see whether it is kept.';
  return `5 MB written and read back in ${ms} ms. ${kept}`;
}

async function library(): Promise<string> {
  const store = await Store.open();
  const list = await store.list();
  let pictures = 0;
  for (const { id, title } of list) {
    const loaded = await store.load(id);
    need(loaded, `“${title}” can’t be read`);
    const { body } = parseDocument(loaded.saved);
    const wanted = usedAssets(body);
    const found = await store.assets(wanted);
    need(found.size === wanted.length, `“${title}” misses a picture`);
    pictures += found.size;
  }
  return list.length ? `${list.length} ${list.length === 1 ? 'document' : 'documents'} with ${pictures} pictures, all readable.` : 'No documents yet.';
}

async function pictures(): Promise<string> {
  const photo = await drawing(3000, 2000, true);
  const small = await importImage(photo);
  need(small.width === 2480, `The photo is ${small.width} pixels wide and should be 2480`);
  const plot = await drawing(900, 600, false);
  const kept = await importImage(plot);
  const [before, after] = [readPng(new Uint8Array(await plot.arrayBuffer())), readPng(kept.bytes)];
  need(before && after && after.width === 900, 'The drawing can’t be read back');
  const pixel = (raster: typeof before, i: number) => raster.pixels[i * raster.channels];
  for (let i = 0; i < 900 * 600; i += 97) need(pixel(before, i) === pixel(after, i), 'The drawing has changed');
  return `Photo ${kb(photo.size)} → ${kb(small.bytes.length)}, drawing ${kb(plot.size)} → ${kb(kept.bytes.length)}, same pixels.`;
}

async function files(): Promise<string> {
  const plot = await importImage(await drawing(300, 200, false));
  const body = sampleBody();
  const withPicture = body.copy(body.content.addToEnd(n('figure', { id: 'fig-a', asset: plot.id, width: 60 }, n('caption', null, 'Grüße, ∫x²'))));
  const saved = serializeDocument({ body: withPicture, settings: { ...DEFAULT_SETTINGS, ...FORMATS.journal.settings }, bibliography: '' });
  const bytes = writeDocumentFile(saved, [plot]);
  const opened = await openFile(bytes, importImage);
  need(JSON.stringify(opened.saved) === JSON.stringify(saved), 'The document has changed');
  need(!opened.damaged && opened.assets[0]?.id === plot.id && (await identify(opened.assets[0].bytes)) === plot.id, 'The picture has changed');
  const byAi = await openFile(new TextEncoder().encode('---\nmodulo: 1\ntitle: Hello\n---\n\nAs @eq-a says,\n\n$$\nx^2\n$$ {#eq-a}\n'), importImage);
  need(byAi.notes.length === 0, byAi.notes.join(' '));
  return `Saved and opened again without a difference, ${kb(bytes.length)}. Plain text opens too.`;
}

const editing = (place: HTMLElement) => withEditor(place, doc(n('title', null, 'T'), p('one'), p('two'), p('three')), (editor) => {
  const start = editor.state.doc;
  const select = (word: string) => {
    let found = -1;
    editor.state.doc.descendants((node, pos) => void (found < 0 && node.isText && node.text!.includes(word) && (found = pos + node.text!.indexOf(word))));
    need(found >= 0, `“${word}” is gone`);
    editor.view.dispatch(editor.state.tr.setSelection(TextSelection.create(editor.state.doc, found, found + word.length)));
  };
  const types = () => editor.state.doc.children.map((node) => node.type.name).join(' ');
  const run = (name: string, done: boolean) => need(done, `${name} did nothing`);
  select('two');
  run('Code', editor.run(setStyle('code')));
  need(types() === 'title paragraph code_block paragraph', `Code made: ${types()}`);
  run('Body', editor.run(setStyle('body')));
  need(editor.state.doc.eq(start), 'Code and back changed the text');
  select('three');
  run('List', editor.run(toggleList('bullet_list')));
  run('Undo', editor.run(undo));
  run('Redo', editor.run(redo));
  need(types().endsWith('bullet_list'), `The list made: ${types()}`);
  editor.view.dispatch(editor.state.tr.setSelection(Selection.near(editor.state.doc.resolve(4))));
  run('Footnote', editor.run(insertFootnote));
  select('one');
  run('Tab', editor.run(editorKeys.Tab!));
  editor.view.dispatch(editor.state.tr.setSelection(TextSelection.atEnd(editor.state.doc)));
  run('Table', editor.run(insertTable(3, 3)));
  editor.view.dispatch(editor.state.tr.setSelection(TextSelection.atEnd(editor.state.doc)));
  editor.run(insertBlock('toc'));
  for (let i = 0; i < 50 && editor.run(undo); i++);
  need(editor.state.doc.content.firstChild!.eq(start.firstChild!) && editor.state.doc.textContent === start.textContent, 'Undo did not lead back to the start');
  return 'Code, lists, footnotes, tables, undo and redo work.';
});

const typing = (place: HTMLElement) => withEditor(place, longBody(), async (editor) => {
  const times: number[] = [];
  const at = Math.floor(editor.state.doc.content.size / 2);
  editor.view.dispatch(editor.state.tr.setSelection(Selection.near(editor.state.doc.resolve(at))).scrollIntoView());
  await frame();
  for (let i = 0; i < 40; i++) {
    const start = performance.now();
    editor.view.dispatch(editor.state.tr.insertText('abcde '[i % 6]!));
    editor.view.dom.getBoundingClientRect();
    times.push(performance.now() - start);
    await frame();
  }
  const [usual, slowest] = [Math.round(middle(times)), Math.round(Math.max(...times))];
  const text = `A letter in a document of 20,000 words takes ${usual} ms, the slowest ${slowest} ms.`;
  return usual > 50 ? { status: 'failed' as const, text: `${text} That is slow.` } : text;
});

const scrolling = (place: HTMLElement) => withEditor(place, longBody(), async () => {
  await frame();
  const gaps: number[] = [];
  let last = await frame();
  for (let i = 0; i < 120; i++) {
    place.scrollTop += 90;
    const now = await frame();
    gaps.push(now - last);
    last = now;
  }
  const rate = Math.round(1000 / (gaps.reduce((a, b) => a + b, 0) / gaps.length));
  return `${rate} pictures per second, the longest pause ${Math.round(Math.max(...gaps))} ms.`;
});

const FORMULAS = [
  '\\int_0^\\infty e^{-x^2}\\,dx = \\frac{\\sqrt{\\pi}}{2}', '\\sum_{n=1}^{\\infty} \\frac{1}{n^2}', '\\begin{pmatrix} a & b \\\\ c & d \\end{pmatrix}', 'f(x) = \\begin{cases} x & x > 0 \\\\ 0 & \\text{otherwise} \\end{cases}',
  '\\begin{aligned} a &= b + c \\\\ &= d \\end{aligned}', '\\lim_{h \\to 0} \\frac{f(x+h) - f(x)}{h}', '\\mathbf{E} \\cdot \\mathrm{d}\\mathbf{A}', '\\hat{H}\\psi = E\\psi', '\\overline{z} \\in \\mathbb{C}', '\\sqrt[3]{x} \\approx \\binom{n}{k}',
  '\\nabla \\times \\mathbf{B} = \\mu_0 \\mathbf{J}', '\\left\\lVert x \\right\\rVert \\leq \\left( \\frac{a}{b} \\right)^{2}', '\\underbrace{a + b}_{c}', '\\mathcal{L}\\{f\\}(s)', '\\vec{v} = \\dot{x}\\,\\hat{\\imath}',
];

function pdf(place: HTMLElement, name: keyof typeof FORMATS) {
  return async (): Promise<Result | string> => {
    const store = await Store.open();
    const typesetter = new Typesetter(store);
    try {
      const sample = sampleBody();
      const body = name === 'journal' ? doc(...sample.children, h(1, null, 'Formulas'), ...FORMULAS.map((latex) => equation(null, latex, false)), n('code_block', { language: 'js' }, 'const a = 1;'), n('quote', null, p('Quoted'))) : sample;
      const start = performance.now();
      const made = await typesetter.make({ body, settings: { ...DEFAULT_SETTINGS, ...FORMATS[name].settings }, bibliography: '' });
      const ms = Math.round(performance.now() - start);
      need(made, 'The PDF was not made');
      const canvas = document.createElement('canvas');
      const pages = await drawPage(made.pdf, 1, canvas);
      const { data } = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height);
      let dark = 0;
      for (let i = 0; i < data.length; i += 4) if (data[i]! < 110) dark++;
      need(dark > 2000, 'The first page is empty');
      place.replaceChildren(canvas);
      const text = `${pages} ${pages === 1 ? 'page' : 'pages'} in ${ms} ms, ${kb(made.pdf.length)}.`;
      return made.notes.length ? note(`${text} ${made.notes.join(' ')}`) : text;
    } finally {
      typesetter.stop();
    }
  };
}

async function formulas(): Promise<string> {
  for (const latex of FORMULAS) {
    const { error } = renderMath(latex, true);
    need(!error, `${latex}: ${error}`);
  }
  await Promise.resolve();
  return `${FORMULAS.length} kinds of formulas are shown.`;
}

async function fonts(): Promise<string> {
  const names = Object.values(FONTS).map(({ name }) => name);
  for (const name of names) need((await document.fonts.load(`16px "${name}"`)).length, `${name} could not be loaded`);
  return `${names.join(', ')} are loaded.`;
}

async function offline(): Promise<Result | string> {
  if (!('serviceWorker' in navigator)) return note('This browser can’t work offline here.');
  const registration = await navigator.serviceWorker.getRegistration('/');
  const stored = (await (await caches.open('pdf-engine')).keys()).length;
  if (!registration?.active) return note('Not ready yet. Open the app once, wait a few seconds and run this again.');
  if (stored < ENGINE_URLS.length) return note(`The app works offline. For PDFs, ${stored} of ${ENGINE_URLS.length} files are stored so far. The app fetches the rest when it is open.`);
  return `The app and all ${stored} files for PDFs are stored on this device.`;
}

function sharing(): Promise<Result | string> {
  const can = (name: string, type: string) => !!navigator.canShare?.({ files: [new File(['x'], name, { type })] });
  const [forPdf, forModulo] = [can('a.pdf', 'application/pdf'), can('a.modulo', 'application/octet-stream')];
  return Promise.resolve(forPdf && forModulo ? 'PDF and .modulo files can go to the share sheet.' : note(`Shared: PDF ${forPdf ? 'yes' : 'no'}, .modulo ${forModulo ? 'yes' : 'no'}. What can’t be shared is downloaded.`));
}

async function sources(): Promise<Result | string> {
  try {
    const found = await lookUpDoi('10.1038/nature14539');
    return /LeCun/.test(found) ? 'A source was found by its DOI.' : note(`Unexpected answer: ${found.slice(0, 80)}`);
  } catch (error) {
    return note(`No answer: ${error instanceof Error ? error.message : String(error)}`);
  }
}

/** Everything that can be tried without a person. The quick ones come first. */
export const automaticChecks = (preview: HTMLElement): Check[] => [
  { name: 'Storage keeps what it gets', run: storage },
  { name: 'Your documents can be read', run: library },
  { name: 'Fonts', run: fonts },
  { name: 'Pictures get smaller', run: pictures },
  { name: 'Files', run: files },
  { name: 'Editing', run: editing },
  { name: 'Typing speed', run: typing },
  { name: 'Scrolling speed', run: scrolling },
  { name: 'Formulas on the page', run: formulas },
  ...(Object.keys(FORMATS) as (keyof typeof FORMATS)[]).map((name) => ({ name: `PDF, ${FORMATS[name].name}`, run: pdf(preview, name) })),
  { name: 'Sharing', run: sharing },
  { name: 'Offline', run: offline },
  { name: 'Sources by DOI', run: sources },
];
