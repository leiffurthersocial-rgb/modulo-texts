import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { unzipSync } from 'fflate';
import { newPaper, saved, shortcut, text } from './helpers';

let problems: string[] = [];
test.beforeEach(({ page }) => {
  problems = [];
  page.on('pageerror', (error) => problems.push(error.message));
});
test.afterEach(() => expect(problems).toEqual([]));

const bar = (page: Parameters<typeof text>[0]) => page.getByRole('toolbar', { name: 'Selected text' });

test('there are three ways out of a code box', async ({ page }) => {
  await newPaper(page);
  const boxes = text(page).locator('pre');
  await page.keyboard.type('``` one');
  for (let i = 0; i < 3; i++) await page.keyboard.press('Enter');
  await page.keyboard.type('after one');
  await expect(boxes).toHaveText(['one']);
  await expect(text(page).locator('> p').last()).toHaveText('after one');

  await page.keyboard.press('Enter');
  await page.keyboard.type('``` two');
  await shortcut(page, 'Mod+Enter');
  await page.keyboard.type('after two');
  await expect(text(page).locator('> p').last()).toHaveText('after two');

  await page.keyboard.press('Enter');
  await page.keyboard.type('``` three');
  await page.getByRole('button', { name: 'Continue below' }).click();
  await page.keyboard.type('after three');
  await expect(text(page).locator('> p').last()).toHaveText('after three');
  await expect(boxes).toHaveText(['one', 'two', 'three']);
});

test('only the selected lines of a code box become text', async ({ page }) => {
  await newPaper(page);
  await page.keyboard.type('``` first');
  for (const line of ['second', 'third']) {
    await page.keyboard.press('Enter');
    await page.keyboard.type(line);
  }
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('Home');
  await page.keyboard.press('Shift+End');
  await bar(page).getByRole('button', { name: 'Turn into text' }).click();
  await expect(text(page).locator('pre')).toHaveText(['first', 'third']);
  await expect(text(page).locator('pre + p')).toHaveText('second');
  await shortcut(page, 'Mod+z');
  await expect(text(page).locator('pre')).toHaveCount(1);
});

test('a click below a code box at the end goes on with text', async ({ page }) => {
  await newPaper(page);
  await page.keyboard.type('``` last');
  const box = (await text(page).locator('pre').boundingBox())!;
  await page.mouse.click(box.x + 50, box.y + box.height + 90);
  await page.keyboard.type('more');
  await expect(text(page).locator('pre + p')).toHaveText('more');
});

test('selected words get a bar of their own', async ({ page }) => {
  await newPaper(page);
  await page.keyboard.type('plain words');
  await expect(bar(page)).toHaveCount(0);
  await page.keyboard.press('Shift+Home');
  await expect(bar(page)).toBeVisible();
  await bar(page).getByRole('button', { name: 'Bold' }).click();
  await expect(text(page).locator('strong')).toHaveText('plain words');
  await bar(page).getByRole('button', { name: 'Style of the selection' }).click();
  await bar(page).getByRole('menuitemradio', { name: 'Heading 1' }).click();
  await expect(text(page).locator('h1[data-id]')).toHaveText('plain words');
  await page.keyboard.press('ArrowRight');
  await expect(bar(page)).toHaveCount(0);
});

test('a format changes the look, and the appearance is kept for the device', async ({ page }) => {
  await newPaper(page);
  await page.getByRole('button', { name: 'More', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Settings' }).click();
  const settings = page.getByRole('dialog', { name: 'Settings' });
  await settings.getByRole('radio', { name: 'Manuscript' }).check();
  await expect(text(page)).toHaveCSS('font-family', /STIX Two Text/);
  await settings.getByRole('tab', { name: 'Look' }).press('ArrowRight');
  await expect(settings.getByRole('switch', { name: 'Line numbers' })).toBeChecked();
  await settings.getByRole('tab', { name: 'Writing' }).click();
  await settings.getByRole('radio', { name: 'Dark' }).check();
  await expect(page.locator('html')).toHaveCSS('color-scheme', 'dark');
  await settings.getByRole('tab', { name: 'Tutorials' }).click();
  await settings.getByText('Formulas', { exact: true }).click();
  await expect(settings.getByText('Fraction', { exact: true })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(settings).toHaveCount(0);
  await expect(text(page)).toBeFocused();
  await saved(page);
  await page.reload();
  await expect(page.locator('html')).toHaveCSS('color-scheme', 'dark');
  await expect(text(page)).toHaveCSS('font-family', /STIX Two Text/);
});

test('the check finds mistakes, goes there, and forgets them once they are fixed', async ({ page }) => {
  await newPaper(page);
  await page.keyboard.type('Look at the the result.');
  await shortcut(page, 'Mod+k');
  await page.keyboard.type('check');
  await page.keyboard.press('Enter');
  const panel = page.getByRole('dialog', { name: 'Check the document' });
  await panel.getByRole('button', { name: /same word twice/ }).click();
  await expect(text(page)).toBeFocused();
  await page.keyboard.type('the');
  await expect(panel).toContainText('Nothing found');
  await expect(text(page)).toContainText('Look at the result.');
});

test('a DOI becomes a source that can be cited', async ({ page }) => {
  await page.route('https://api.crossref.org/**', (route) => route.fulfill({
    headers: { 'access-control-allow-origin': '*' },
    body: ' @article{LeCun_2015, title={Deep learning}, volume={521}, DOI={10.1038/nature14539}, journal={Nature}, author={LeCun, Yann and Bengio, Yoshua and Hinton, Geoffrey}, year={2015}, month=May, pages={436–444} }\n',
  }));
  await newPaper(page);
  await page.keyboard.type('Known since long ');
  await shortcut(page, 'Mod+k');
  await page.keyboard.type('sources and');
  await page.keyboard.press('Enter');
  const dialog = page.getByRole('dialog', { name: 'Sources and citations' });
  await dialog.getByLabel('Add by DOI, or paste BibTeX').fill('https://doi.org/10.1038/nature14539');
  await page.keyboard.press('Enter');
  await expect(dialog.getByText('Added: LeCun')).toBeVisible();
  await dialog.locator('.source-list button').first().click();
  await expect(text(page).locator('[data-cite]')).toHaveAttribute('data-text', '[1]');
});

test('the headings show the whole document and lead there', async ({ page }) => {
  await newPaper(page);
  await page.keyboard.type('# First');
  await page.keyboard.press('Enter');
  await page.keyboard.type('## Inner');
  await page.keyboard.press('Enter');
  await page.keyboard.type('end');
  await page.getByRole('button', { name: 'Headings', exact: true }).click();
  await expect(page.getByRole('menuitemradio')).toHaveText(['1First', '1.1Inner']);
  await page.getByRole('menuitemradio', { name: 'First' }).click();
  await page.keyboard.type('Very ');
  await expect(text(page).locator('h1[data-id]')).toHaveText('Very First');
});

test('tutorials and settings open without a document', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Tutorials' }).click();
  await expect(page.getByText('You write the text and say what each part is')).toBeVisible();
  await page.getByRole('tab', { name: 'Writing' }).click();
  await expect(page.getByRole('switch', { name: 'Check spelling' })).toBeChecked();
  await expect(page.getByText('This document')).toHaveCount(0);
});

test('a photo gets small, and a drawing keeps every pixel', async ({ page }) => {
  await newPaper(page);
  const draw = (photo: boolean) => page.evaluate((isPhoto) => {
    const canvas = document.createElement('canvas');
    [canvas.width, canvas.height] = [1200, 900];
    const context = canvas.getContext('2d')!;
    const image = context.createImageData(1200, 900);
    for (let i = 0; i < image.data.length; i += 4) {
      const [x, y] = [(i / 4) % 1200, Math.floor(i / 4800)];
      const grain = (Math.sin(i * 12.9898) * 43758.5453) % 6;
      image.data.set(isPhoto ? [x / 6 + grain, y / 5 + grain, (x + y) / 12 + grain, 255] : (x >> 4) % 5 ? [255, 255, 255, 255] : [20, 90, 60, 255], i);
    }
    context.putImageData(image, 0, 0);
    return canvas.toDataURL('image/png').split(',')[1]!;
  }, photo);
  const sizes: Record<string, number> = {};
  for (const name of ['photo', 'drawing']) {
    const buffer = Buffer.from(await draw(name === 'photo'), 'base64');
    sizes[name] = buffer.length;
    const chooser = page.waitForEvent('filechooser');
    await shortcut(page, 'Mod+k');
    await page.keyboard.type('figure');
    await page.keyboard.press('Enter');
    await (await chooser).setFiles({ name: `${name}.png`, mimeType: 'image/png', buffer });
    await expect(text(page).locator('figure img')).toHaveCount(name === 'photo' ? 1 : 2);
  }
  const download = page.waitForEvent('download');
  await shortcut(page, 'Mod+s');
  const files = unzipSync(readFileSync(await (await download).path()));
  const names = Object.keys(files).filter((name) => name.startsWith('assets/')).sort();
  expect(names).toEqual([expect.stringMatching(/figure-\d\.(jpg|png)/), expect.stringMatching(/figure-\d\.(jpg|png)/)]);
  expect(files[names.find((name) => name.endsWith('.jpg'))!]!.length).toBeLessThan(sizes.photo! / 3);
  expect(files[names.find((name) => name.endsWith('.png'))!]!.length).toBeLessThanOrEqual(sizes.drawing!);
});
