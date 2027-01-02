import { expect, test, type Download } from '@playwright/test';
import { strFromU8, unzipSync } from 'fflate';
import { readFile } from 'node:fs/promises';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { insert, newPaper, picture, saved, shortcut, text } from './helpers';

/** Playwright's WebKit on Linux reports spaces in file names as underscores. */
const nameOf = (file: Download) => file.suggestedFilename().replaceAll('_', ' ');

let problems: string[] = [];
test.beforeEach(({ page }) => {
  problems = [];
  page.on('pageerror', (error) => problems.push(error.message));
});
test.afterEach(() => expect(problems).toEqual([]));

test('text is there again after a reload', async ({ page }) => {
  await newPaper(page);
  await page.keyboard.type('A pendulum swings.');
  await saved(page);
  await page.reload();
  await expect(text(page)).toContainText('A pendulum swings.');
  await expect(text(page).locator('[data-front="title"]')).toHaveText('On pendulums');
});

test('text typed a moment before the page goes away is kept', async ({ page }) => {
  await newPaper(page);
  await saved(page);
  await page.keyboard.type('Last words');
  await page.reload();
  await expect(text(page)).toContainText('Last words');
});

test('typing shortcuts and keyboard shortcuts format text', async ({ page }) => {
  await newPaper(page);
  await page.keyboard.type('# Results');
  await expect(text(page).locator('h1[data-id]')).toHaveText('Results');
  await expect(text(page).locator('h1[data-id]')).toHaveAttribute('data-number', '1');
  await page.keyboard.press('Enter');
  await page.keyboard.type('This is **bold** and ');
  await shortcut(page, 'Mod+i');
  await page.keyboard.type('slanted');
  await shortcut(page, 'Mod+i');
  await page.keyboard.type(' text');
  await expect(text(page).locator('strong')).toHaveText('bold');
  await expect(text(page).locator('em')).toHaveText('slanted');
  await page.keyboard.press('Enter');
  await page.keyboard.type('- one');
  await page.keyboard.press('Enter');
  await page.keyboard.type('two');
  await expect(text(page).locator('ul > li')).toHaveCount(2);
  await shortcut(page, 'Mod+Alt+2');
  await expect(text(page).locator('h2')).toHaveText('two');
});

test('fast typing keeps the order of the letters in new blocks', async ({ page }) => {
  await newPaper(page);
  for (const start of ['# ', '## ', '- ', '> ', '1. ', '# ', '### ', '- ', '# ', '## ']) {
    await page.keyboard.type(`${start}Results`);
    await page.keyboard.press('Enter');
    await page.keyboard.press('Enter');
    await page.keyboard.type('Next');
    await page.keyboard.press('Enter');
  }
  const lines = (await text(page).innerText()).split(/\n+/).map((line) => line.trim()).filter(Boolean).slice(1);
  expect(new Set(lines)).toEqual(new Set(['Results', 'Next']));
});

test('a formula is typed, opened again, changed and undone', async ({ page }) => {
  await newPaper(page);
  await page.keyboard.type('Here $x^2$ is a square');
  const formula = text(page).locator('.math-inline');
  await expect(formula.locator('.katex')).toBeVisible();
  await formula.click();
  const field = page.getByRole('textbox', { name: 'Formula source' });
  await expect(field).toBeFocused();
  await expect(field).toHaveValue('x^2');
  await page.keyboard.type('+1');
  await page.keyboard.press('Enter');
  await expect(formula).toHaveAttribute('aria-label', 'x^2+1');
  await expect(text(page)).toBeFocused();
  await shortcut(page, 'Mod+z');
  await expect(formula).toHaveAttribute('aria-label', 'x^2');
  await shortcut(page, 'Mod+Shift+z');
  await expect(formula).toHaveAttribute('aria-label', 'x^2+1');
});

test('suggestions complete LaTeX commands and Tab moves through the gaps', async ({ page }) => {
  await newPaper(page);
  await shortcut(page, 'Mod+Shift+m');
  await page.keyboard.type('\\fra');
  await page.keyboard.press('Enter');
  await page.keyboard.type('a');
  await page.keyboard.press('Tab');
  await page.keyboard.type('b');
  await expect(page.getByRole('textbox', { name: 'Formula source' })).toHaveValue('\\frac{a}{b}');
  await page.keyboard.press('Enter');
  await page.keyboard.type('After');
  await expect(text(page).locator('.math-block + p')).toHaveText('After');
});

test('references follow their equation when numbers change', async ({ page }) => {
  await newPaper(page);
  await page.keyboard.type('$$E=mc^2$$');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.type('See @eq');
  await expect(page.getByRole('option')).toHaveCount(1);
  await page.keyboard.press('Enter');
  const reference = text(page).locator('[data-ref]');
  await expect(reference).toHaveAttribute('data-text', /\(1\)/);
  await text(page).locator('[data-front="title"]').click();
  await page.keyboard.press('End');
  await page.keyboard.press('Enter');
  await insert(page, 'Equation');
  await page.keyboard.type('a=b');
  await page.keyboard.press('Enter');
  await expect(text(page).locator('.math-block')).toHaveCount(2);
  await expect(reference).toHaveAttribute('data-text', /\(2\)/);
});

test('a picture becomes a numbered figure and survives a reload', async ({ page }) => {
  await newPaper(page);
  const file = await picture(page);
  const chooser = page.waitForEvent('filechooser');
  await insert(page, 'Figure');
  await (await chooser).setFiles(file);
  const figure = text(page).locator('figure');
  await expect(figure.locator('img')).toBeVisible();
  await page.keyboard.type('A green box');
  await expect(figure.locator('figcaption')).toHaveText('A green box');
  await expect(figure.locator('figcaption')).toHaveAttribute('data-number', 'Figure 1');
  await saved(page);
  await page.reload();
  await expect.poll(() => figure.locator('img').evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(300);
});

test('a table is filled in with Tab', async ({ page }) => {
  await newPaper(page);
  await insert(page, 'Table');
  const table = text(page).locator('table');
  await expect(table).toBeVisible();
  await table.locator('th').first().click();
  for (const word of ['Angle', 'Period', 'Loss', '5']) {
    await page.keyboard.type(word);
    await page.keyboard.press('Tab');
  }
  await expect(table.locator('th')).toHaveText(['Angle', 'Period', 'Loss']);
  await expect(table.locator('td').first()).toHaveText('5');
});

test('a footnote is written in its own panel', async ({ page }) => {
  await newPaper(page);
  await page.keyboard.type('Small angles only');
  await shortcut(page, 'Mod+Alt+5');
  const panel = page.getByRole('textbox', { name: 'Footnote' });
  await expect(panel).toBeFocused();
  await page.keyboard.type('Below 15 degrees');
  await page.keyboard.press('Enter');
  await page.keyboard.type('.');
  await expect(panel).toHaveCount(0);
  await expect(text(page).locator('.footnote')).toHaveAttribute('data-number', '1');
  await text(page).locator('.footnote').click();
  await expect(panel).toHaveText('Below 15 degrees');
});

test('a second window only reads until it takes over', async ({ page, context }) => {
  await newPaper(page);
  await page.keyboard.type('First');
  await saved(page);
  const second = await context.newPage();
  await second.goto(page.url());
  await expect(second.getByText('open in another window')).toBeVisible();
  await expect(text(second)).toHaveAttribute('contenteditable', 'false');
  await page.keyboard.type(' and more');
  await second.getByRole('button', { name: 'Edit here instead' }).click();
  await expect(text(second)).toHaveAttribute('contenteditable', 'true');
  await expect(text(second)).toContainText('First and more');
  await expect(text(page)).toHaveAttribute('contenteditable', 'false');
});

test('the preview shows the finished pages', async ({ page }) => {
  await newPaper(page);
  await page.keyboard.type('Visible on paper');
  await shortcut(page, 'Mod+p');
  await expect(page.getByTestId('preview-status')).toHaveText('1 page', { timeout: 50_000 });
  const canvas = page.locator('.preview-page canvas');
  await expect(canvas).toBeVisible();
  const dark = () => canvas.evaluate((c: HTMLCanvasElement) => c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data.filter((v, i) => i % 4 === 0 && v < 100).length);
  await expect.poll(dark).toBeGreaterThan(100);
  const before = await dark();
  if (!(await text(page).isVisible())) return; // Narrow windows show either the text or the preview.
  await text(page).locator('> p').last().click();
  await page.keyboard.press('End');
  await page.keyboard.type(' and quickly updated');
  await expect.poll(dark, { timeout: 20_000 }).toBeGreaterThan(before);
});

test('the exported PDF holds the document', async ({ page }) => {
  await newPaper(page);
  await page.keyboard.type('Exported words with $a+b$ inside');
  await shortcut(page, 'Mod+Shift+e');
  await expect(page.getByTestId('export-status')).toContainText('is ready', { timeout: 50_000 });
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download' }).click();
  const file = await download;
  expect(nameOf(file)).toBe('On pendulums.pdf');
  const pdf = await getDocument({ data: new Uint8Array(await readFile(await file.path())) }).promise;
  const { items } = await (await pdf.getPage(1)).getTextContent();
  const words = items.map((item) => ('str' in item ? item.str : '')).join('');
  expect(words).toContain('On pendulums');
  expect(words).toContain('Exported words with');
});

test('a document saved as a file opens again', async ({ page }) => {
  await newPaper(page, 'Kept in a file');
  await page.keyboard.type('With a $x$ formula');
  const download = page.waitForEvent('download');
  await shortcut(page, 'Mod+s');
  const file = await download;
  expect(nameOf(file)).toBe('Kept in a file.modulo');
  const buffer = await readFile(await file.path());
  await page.getByRole('button', { name: 'All documents' }).click();
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Open a file' }).click();
  await (await chooser).setFiles({ name: 'Kept in a file.modulo', mimeType: 'application/octet-stream', buffer });
  await expect(text(page)).toContainText('With a');
  await expect(text(page).locator('.math-inline')).toHaveAttribute('aria-label', 'x');
  await page.getByRole('button', { name: 'All documents' }).click();
  await expect(page.locator('.documents li')).toHaveCount(2);
});

test('a deleted document can be brought back', async ({ page }) => {
  await newPaper(page, 'Precious');
  await saved(page);
  await page.getByRole('button', { name: 'All documents' }).click();
  await page.getByRole('button', { name: 'Delete Precious' }).click();
  await expect(page.locator('.documents li a')).toHaveCount(0);
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page.locator('.documents li a')).toHaveCount(1);
});

test('actions and shortcuts can be found from the keyboard', async ({ page }) => {
  await newPaper(page);
  await shortcut(page, 'Mod+k');
  await page.keyboard.type('quote');
  await expect(page.getByRole('option').first()).toHaveText('Quote');
  await page.keyboard.press('Enter');
  await page.keyboard.type('To be');
  await expect(text(page).locator('blockquote')).toHaveText('To be');
  await shortcut(page, 'Mod+/');
  await expect(page.getByRole('heading', { name: 'Keyboard shortcuts' })).toBeVisible();
  await page.keyboard.press('Escape');
  await page.keyboard.type(' or not');
  await expect(text(page).locator('blockquote')).toHaveText('To be or not');
});

test('settings change the page and are kept', async ({ page }) => {
  await newPaper(page);
  await page.getByRole('button', { name: 'More', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Settings' }).click();
  await page.getByRole('radio', { name: 'STIX Two Text' }).check();
  await page.getByRole('switch', { name: 'Number the headings' }).uncheck();
  await page.getByRole('button', { name: 'Close' }).click();
  await page.keyboard.type('# Plain');
  await expect(text(page).locator('h1[data-id]')).not.toHaveAttribute('data-number');
  await saved(page);
  await page.reload();
  await expect(text(page)).toHaveCSS('font-family', /STIX Two Text/);
});

test('works without a connection, including the PDF', async ({ page, context, browserName }) => {
  test.skip(browserName !== 'chromium', 'Playwright can only cut the connection of a service worker in Chromium');
  await page.goto('/');
  await page.evaluate(() => navigator.serviceWorker.ready);
  await expect.poll(() => page.evaluate(async () => (await (await caches.open('pdf-engine')).keys()).length), { timeout: 30_000 }).toBeGreaterThan(15);
  await context.setOffline(true);
  await page.reload();
  await newPaperOffline();
  await shortcut(page, 'Mod+Shift+e');
  await expect(page.getByTestId('export-status')).toContainText('is ready', { timeout: 30_000 });

  async function newPaperOffline() {
    await page.getByRole('button', { name: 'New paper' }).click();
    await page.keyboard.type('Written on a train');
    await saved(page);
  }
});

test('a paper leaves as LaTeX with its pictures', async ({ page }) => {
  await newPaper(page);
  await page.keyboard.type('Energy $E=mc^2$ for 50% of cases');
  await page.keyboard.press('Enter');
  const chooser = page.waitForEvent('filechooser');
  await insert(page, 'Figure');
  await (await chooser).setFiles(await picture(page));
  await expect(text(page).locator('figure img')).toBeVisible();
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'More', exact: true }).click();
  await page.locator('.menu-item > span', { hasText: 'Save as LaTeX' }).click();
  const file = await download;
  expect(nameOf(file)).toBe('On pendulums LaTeX.zip');
  const files = unzipSync(new Uint8Array(await readFile(await file.path())));
  expect(Object.keys(files).sort()).toEqual(['On pendulums.tex', 'images/figure-1.png']);
  expect(strFromU8(files['On pendulums.tex']!)).toContain('Energy $E=mc^2$ for 50\\% of cases');
});

test('undo from the system, as from the iPad’s on-screen keyboard, is the app’s own undo', async ({ page }) => {
  await newPaper(page);
  await page.keyboard.type('kept');
  await shortcut(page, 'Mod+b');
  await page.keyboard.type(' gone');
  const system = (inputType: string) => page.evaluate((type) => {
    const event = new InputEvent('beforeinput', { inputType: type, bubbles: true, cancelable: true });
    document.activeElement!.dispatchEvent(event);
    return event.defaultPrevented;
  }, inputType);
  const line = text(page).locator('> p').last();
  await expect(line).toHaveText('kept gone');
  expect(await system('historyUndo')).toBe(true);
  await expect(line).toHaveText('kept');
  expect(await system('historyRedo')).toBe(true);
  await expect(line).toHaveText('kept gone');

  await insert(page, 'Footnote');
  await page.keyboard.type('note');
  await expect(page.getByRole('textbox', { name: 'Footnote' })).toHaveText('note');
  expect(await system('historyUndo')).toBe(true);
  await expect(text(page)).not.toContainText('note');
});

test('equation, raised and lowered text have shortcuts that iPadOS leaves alone', async ({ page }) => {
  await newPaper(page);
  await page.keyboard.type('x');
  await shortcut(page, 'Mod+Alt+ArrowUp');
  await page.keyboard.type('2');
  await shortcut(page, 'Mod+Alt+ArrowUp');
  await shortcut(page, 'Mod+Alt+ArrowDown');
  await page.keyboard.type('i');
  await expect(text(page).locator('sup')).toHaveText('2');
  await expect(text(page).locator('sub')).toHaveText('i');
  await shortcut(page, 'Mod+Alt+k');
  await expect(page.getByRole('dialog', { name: 'Keyboard shortcuts' })).toBeVisible();
  await page.keyboard.press('Escape');
  await shortcut(page, 'Mod+Alt+4');
  await expect(page.getByRole('group', { name: 'Equation' })).toBeVisible();
});
