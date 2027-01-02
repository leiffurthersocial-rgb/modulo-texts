import { expect, test, type Page } from '@playwright/test';
import { insert, newPaper, picture, saved, shortcut, text } from './helpers';

let problems: string[] = [];
test.beforeEach(({ page }) => {
  problems = [];
  page.on('pageerror', (error) => problems.push(error.message));
});
test.afterEach(() => expect(problems).toEqual([]));

const field = (page: Page) => page.getByLabel('Formula source');
const paste = (page: Page, html: string, plain = 'x') => page.evaluate(([html, plain]) => {
  const data = new DataTransfer();
  data.setData('text/html', html!);
  data.setData('text/plain', plain!);
  const event = new ClipboardEvent('paste', { bubbles: true, cancelable: true });
  // Firefox gives events made by a page an empty clipboard.
  Object.defineProperty(event, 'clipboardData', { value: data });
  document.activeElement!.dispatchEvent(event);
}, [html, plain]);

test('opening a formula far down keeps it in view', async ({ page }) => {
  await newPaper(page);
  await paste(page, `${'<p>Some words to fill the page with text.</p>'.repeat(60)}<p>End</p>`);
  await text(page).locator('> p').last().click();
  await page.keyboard.press('End');
  await page.keyboard.type(' $a$');
  const before = await page.locator('.desk').evaluate((desk) => desk.scrollTop);
  expect(before).toBeGreaterThan(300);
  await text(page).locator('.math-inline').click();
  await expect(field(page)).toBeFocused();
  await expect(field(page)).toBeInViewport({ ratio: 1 });
  await page.keyboard.type('\\al');
  await expect(page.locator('.math-panel')).toBeInViewport({ ratio: 0.95 });
  expect(await page.locator('.desk').evaluate((desk) => desk.scrollTop)).toBeGreaterThanOrEqual(before - 20);
});

test('Return finishes a formula that ends in a command', async ({ page }) => {
  await newPaper(page);
  await shortcut(page, 'Mod+e');
  await page.keyboard.type('\\omega = 2\\pi');
  await page.keyboard.press('Enter');
  await expect(field(page)).toHaveCount(0);
  await page.keyboard.type(' and then');
  await expect(text(page)).toContainText('and then');
  await shortcut(page, 'Mod+e');
  await page.keyboard.type('\\beta');
  await page.keyboard.press('ArrowRight');
  await expect(field(page)).toHaveCount(0);
});

test('in a footnote, the toolbar and the typing shortcuts work on the note', async ({ page }) => {
  await newPaper(page);
  await page.keyboard.type('Text');
  await shortcut(page, 'Mod+Alt+f');
  const note = page.locator('.footnote-panel');
  await page.keyboard.type('With $x^2$ and ');
  await expect(note.locator('.katex')).toHaveCount(1);
  await page.getByRole('button', { name: /^Bold/ }).click();
  await page.keyboard.type('bold');
  await expect(note.locator('strong')).toHaveText('bold');
  await expect(page.getByRole('button', { name: /^Formula in the text/ })).toBeDisabled();
  // A formula in a note turns back into what was typed.
  await note.locator('.math-inline').click();
  await expect(note).toContainText('$x^2');
  await page.keyboard.type('y$');
  await expect(note.locator('.katex')).toHaveCount(1);
  await page.keyboard.press('Escape');
  await page.keyboard.type(' goes on');
  await expect(text(page).locator('> p').last()).toContainText('goes on');
});

test('Backspace removes a footnote in two steps, and undo brings it back', async ({ page }) => {
  await newPaper(page);
  await page.keyboard.type('Text');
  await shortcut(page, 'Mod+Alt+f');
  await page.keyboard.type('note');
  await page.keyboard.press('Escape');
  await page.keyboard.press('Backspace');
  await expect(page.locator('.footnote-panel')).toBeVisible();
  await page.keyboard.press('Backspace');
  await expect(text(page).locator('.footnote')).toHaveCount(0);
  await page.keyboard.type('!');
  await expect(text(page).locator('> p').last()).toHaveText('Text!');
  await shortcut(page, 'Mod+z');
  await expect(text(page).locator('.footnote')).toHaveCount(1);
});

test('a slash in the text leaves the line alone', async ({ page }) => {
  await newPaper(page);
  for (const line of ['speed in m /s', 'either /or', '200 /h', '1 /']) {
    await page.keyboard.type(line);
    await page.keyboard.press('Enter');
    await expect(text(page).locator('> p').filter({ hasText: line })).toHaveCount(1);
  }
  await page.keyboard.type('here /foot');
  await page.keyboard.press('Enter');
  await expect(page.locator('.footnote-panel')).toBeVisible();
});

test('code in the text, from the menu', async ({ page }) => {
  await newPaper(page);
  await page.keyboard.type('a ');
  await page.getByRole('button', { name: 'More formatting' }).click();
  await page.locator('.menu-item > span', { hasText: 'Code in the text' }).click();
  await page.keyboard.type('x=1');
  await expect(text(page).locator('p > code')).toHaveText('x=1');
});

test('the keyboard reaches the toolbar and returns', async ({ page }) => {
  await newPaper(page);
  await page.keyboard.press('F6');
  await expect(page.getByRole('button', { name: 'Style', exact: true }).first()).toBeFocused();
  await page.keyboard.press('Enter');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Escape');
  await expect(page.locator('.bar .menu')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await page.keyboard.type('back');
  await expect(text(page)).toContainText('back');
});

test('closing a dialog or the preview with a click lets typing go on', async ({ page }) => {
  await newPaper(page);
  await shortcut(page, 'Mod+k');
  await page.locator('dialog').waitFor();
  await page.mouse.click(5, 400);
  await expect(page.locator('dialog')).toHaveCount(0);
  await page.keyboard.type('one ');
  await shortcut(page, 'Mod+p');
  await page.locator('.preview').getByRole('button', { name: 'Close' }).click();
  await page.keyboard.type('two');
  await expect(text(page)).toContainText('one two');
});

test('a click on a picture selects it', async ({ page }) => {
  await newPaper(page);
  const chooser = page.waitForEvent('filechooser');
  await insert(page, 'Figure');
  await (await chooser).setFiles(await picture(page));
  await page.keyboard.type('The caption');
  await text(page).locator('figure img').click();
  await expect(text(page).locator('figure')).toHaveClass(/is-selected/);
  await page.getByRole('button', { name: 'Figure', exact: true }).click();
  await page.locator('.menu-item > span', { hasText: 'Describe' }).click();
  await page.keyboard.type('A green box');
  await page.keyboard.press('Enter');
  await expect(text(page).locator('figure img')).toHaveAttribute('alt', 'A green box');
  await page.keyboard.press('Delete');
  await expect(text(page).locator('figure')).toHaveCount(0);
});

test('a file dropped beside the text doesn’t replace the app', async ({ page }) => {
  await newPaper(page);
  const kept = await page.locator('.desk').evaluate((desk) => {
    const data = new DataTransfer();
    data.items.add(new File(['x'], 'x.txt', { type: 'text/plain' }));
    const fire = (type: string) => !desk.dispatchEvent(new DragEvent(type, { dataTransfer: data, bubbles: true, cancelable: true }));
    return fire('dragover') && fire('drop');
  });
  expect(kept).toBe(true);
  await expect(page.locator('.banner')).toContainText('Only pictures');
});

test('the style name stays beside its line when the page changes', async ({ page }, { project }) => {
  test.skip(project.name === 'ipad', 'The margin has no room for it there.');
  await newPaper(page);
  await paste(page, `${'<p>Words that wrap when the page gets narrower, and then the line with the cursor moves down. Words that wrap.</p>'.repeat(8)}<h2>Here</h2>`);
  const off = () => page.evaluate(() => {
    const mark = document.querySelector('.margin-mark')!.getBoundingClientRect();
    const line = document.querySelector('.sheet-text > .is-current')!.getBoundingClientRect();
    return Math.abs((mark.top + mark.bottom) / 2 - (line.top + line.bottom) / 2);
  });
  await expect.poll(off).toBeLessThan(6);
  await shortcut(page, 'Mod+p');
  await expect(page.locator('.preview')).toBeVisible();
  await expect.poll(off).toBeLessThan(6);
});

test('an empty line far down keeps the cursor in view and the style name beside it', async ({ page }, { project }) => {
  await newPaper(page);
  await paste(page, `${'<p>Some words to fill the page with text.</p>'.repeat(60)}<p>End</p>`);
  await text(page).locator('> p').last().click();
  await page.keyboard.press('End');
  const before = await page.locator('.desk').evaluate((desk) => desk.scrollTop);
  expect(before).toBeGreaterThan(300);
  await page.keyboard.press('Enter');
  await page.keyboard.type('## ');
  const line = text(page).locator('h2');
  await expect(line).toBeInViewport({ ratio: 1 });
  expect(await page.locator('.desk').evaluate((desk) => desk.scrollTop)).toBeGreaterThanOrEqual(before - 20);
  if (project.name === 'ipad') return;
  const [mark, heading] = [await page.locator('.margin-mark').boundingBox(), await line.boundingBox()];
  expect(Math.abs(mark!.y + mark!.height / 2 - heading!.y - heading!.height / 2)).toBeLessThan(8);
});

test('everything fits a narrow window', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 700 });
  await newPaper(page);
  await insert(page, 'Table');
  await saved(page);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
  await expect(page.getByRole('button', { name: 'Table', exact: true })).toBeInViewport({ ratio: 1 });
});

test('sources can be added, cited with @ and by a click, and are still there after a reload', async ({ page }) => {
  await newPaper(page);
  await page.keyboard.type('Shown by /sources');
  await page.keyboard.press('Enter');
  await page.getByText('Edit everything as BibTeX').click();
  const field = page.getByLabel('BibTeX', { exact: true });
  await field.fill('@article{noether, author = {Noether, Emmy}, title = {Invariante Variationsprobleme}, year = {1918}}\n@book{knuth, author = {Knuth, Donald}, title = {The Book}, year = {1984}}');
  await page.getByRole('button', { name: /^Knuth, 1984/ }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.keyboard.type(' and @noeth');
  await expect(page.locator('.suggest')).toContainText('Invariante');
  await page.keyboard.press('Enter');
  await page.keyboard.type(' too.');
  const cited = text(page).locator('[data-cite]');
  await expect(cited.first()).toHaveAttribute('data-text', '[1]');
  await expect(cited.last()).toHaveAttribute('data-text', '[2]');
  await expect(text(page).locator('.source')).toHaveCount(2);
  await saved(page);
  await page.reload();
  await expect(text(page).locator('.source').last()).toContainText('Invariante Variationsprobleme');
  await expect(text(page)).toContainText(' too.');
});
