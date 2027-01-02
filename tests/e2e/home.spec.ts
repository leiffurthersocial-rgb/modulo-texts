import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import { newPaper, openMenu, saved, shortcut, text } from './helpers';

test('once there are documents, they come right after a short row of formats', async ({ page }) => {
  await newPaper(page, 'Precious');
  await saved(page);
  await page.getByRole('button', { name: 'All documents' }).click();
  const first = page.locator('.documents li').first();
  await expect(first).toBeVisible();
  const visible = page.viewportSize()!.height;
  expect((await first.boundingBox())!.y).toBeLessThan(visible * 0.75);
  for (const name of ['paper', 'journal', 'manuscript', 'report', 'thesis']) await expect(page.getByRole('button', { name: new RegExp(`^New ${name}`, 'i') })).toBeVisible();
  await page.getByRole('button', { name: 'Open an example document' }).click();
  await expect(text(page).locator('h1, h2, h3').first()).toBeVisible();
});

test('a long list of documents can be searched', async ({ page }) => {
  await page.goto('/');
  for (const title of ['Ångström units', 'Bees', 'Cells', 'Dunes', 'Eggs', 'Ferns', 'Galaxies', 'Heat']) {
    await page.getByRole('button', { name: 'New paper' }).click();
    await expect(text(page)).toBeFocused();
    await page.keyboard.type(title);
    await saved(page);
    await page.getByRole('button', { name: 'All documents' }).click();
    await expect(page.locator('.documents a', { hasText: title })).toBeVisible();
  }
  const field = page.getByRole('searchbox', { name: 'Search your documents' });
  await field.fill('angstrom');
  await expect(page.locator('.documents a')).toHaveCount(1);
  await field.fill('zebra');
  await expect(page.getByText('No document has this in its title.')).toBeVisible();
  await field.fill('');
  await expect(page.locator('.documents a')).toHaveCount(8);
});

test('browsers that can install the app get a button for it', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Install Modulo Texts' })).toHaveCount(0);
  await page.evaluate(() => {
    const event = Object.assign(new Event('beforeinstallprompt', { cancelable: true }), {
      prompt: () => ((window as unknown as { asked: boolean }).asked = true, Promise.resolve()),
      userChoice: Promise.resolve({ outcome: 'accepted' }),
    });
    window.dispatchEvent(event);
  });
  await page.getByRole('button', { name: 'Install Modulo Texts' }).click();
  expect(await page.evaluate(() => (window as unknown as { asked: boolean }).asked)).toBe(true);
  await expect(page.getByRole('button', { name: 'Install Modulo Texts' })).toHaveCount(0);
});

test('the export shows the first page, its length and the other formats', async ({ page }) => {
  await newPaper(page);
  await page.keyboard.type('Words on the first page');
  await shortcut(page, 'Mod+Shift+e');
  await expect(page.getByTestId('export-status')).toContainText('1 page', { timeout: 50_000 });
  const canvas = page.locator('.export-page canvas');
  await expect(canvas).toBeVisible();
  expect(await canvas.evaluate((c: HTMLCanvasElement) => c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data.some((v, i) => i % 4 === 0 && v < 120))).toBe(true);
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Markdown', exact: true }).click();
  const file = await download;
  expect(file.suggestedFilename()).toMatch(/\.(md|zip)$/);
  expect(await readFile((await file.path())!, 'utf8')).toContain('Words on the first page');
});

test('the insert menus show a sign and the shortcut of each entry', async ({ page }) => {
  await newPaper(page);
  await page.keyboard.type('/');
  const option = page.locator('.suggest .option', { hasText: 'Footnote' });
  await expect(option.locator('svg')).toBeVisible();
  await expect(option.locator('kbd')).toBeVisible();
  await page.keyboard.press('Escape');
  await page.keyboard.press('Backspace');
  await page.getByRole('button', { name: 'Insert', exact: true }).click();
  await expect(page.locator('.menu-item svg')).toHaveCount(await page.locator('.menu-item').count());
  await page.keyboard.press('Escape');
  await openMenu(page, 'More', 'Keyboard shortcuts');
  await expect(page.getByRole('dialog', { name: 'Keyboard shortcuts' })).toBeVisible();
});
