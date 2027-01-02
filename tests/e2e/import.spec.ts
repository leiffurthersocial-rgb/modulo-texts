import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { strToU8, zipSync } from 'fflate';
import { picture, saved, settled, text } from './helpers';

async function open(page: Page, name: string, data: string | Uint8Array): Promise<void> {
  await page.goto('/');
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Open a file' }).click();
  await (await chooser).setFiles({ name, mimeType: 'application/octet-stream', buffer: Buffer.from(data) });
}

test('the example in the rules for AI opens, and its picture can be added', async ({ page }) => {
  const rules = readFileSync('public/modulo-rules.md', 'utf8');
  await open(page, 'pendulum.modulo', /````modulo\n([^]*?)\n````/.exec(rules)![1]!);
  await expect(text(page).locator('[data-front="title"]')).toHaveText('The pendulum as a clock');
  await expect(text(page).locator('.math-block[data-number="(2)"] .katex')).toBeVisible();
  await expect(page.locator('.banner')).toContainText('picture');

  const add = page.getByRole('button', { name: 'Add the picture' });
  await add.scrollIntoViewIfNeeded();
  await settled(page);
  const chooser = page.waitForEvent('filechooser');
  await add.click();
  await (await chooser).setFiles(await picture(page));
  await expect(text(page).locator('figure img')).toBeVisible();
  await expect(text(page).locator('figcaption', { hasText: 'The pendulum and its angle' })).toHaveCount(1);
  await expect(page.getByRole('button', { name: 'Add the picture' })).toHaveCount(0);
  await saved(page);
  await page.reload();
  await expect(text(page).locator('figure img')).toBeVisible();
});

test('a zip of a text and its picture opens', async ({ page }) => {
  await page.goto('/');
  const { buffer } = await picture(page);
  await open(page, 'plot.modulo', zipSync({ 'document.md': strToU8('# Plots\n\nSee @fig-a.\n\n![A plot](plot.png){#fig-a}\n'), 'plot.png': new Uint8Array(buffer) }));
  await expect(text(page).locator('figure img')).toBeVisible();
  await expect(page.locator('.banner')).toHaveCount(0);
});

test('a file that isn’t a document is refused', async ({ page }) => {
  await open(page, 'x.modulo', new Uint8Array([1, 0, 200, 255]));
  await expect(page.getByRole('alert')).toContainText('not a Modulo file');
});
