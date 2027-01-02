import { expect, test } from '@playwright/test';
import { shortcut, text } from './helpers';

test('the preview follows the cursor, and a tap on a page leads to that place in the text', async ({ page }) => {
  const names = ['amber', 'birch', 'cedar', 'daisy', 'elder', 'fern', 'ginkgo', 'hazel', 'ivy', 'juniper', 'kelp', 'lotus', 'maple', 'nettle', 'olive', 'poppy', 'quince', 'rose', 'sage', 'thyme'];
  const source = names.map((name) => `The chapter on ${name} tells where ${name} grows and who gathers it. ${'Nothing else is said about the plant here. '.repeat(9)}`).join('\n\n');
  await page.goto('/');
  await page.getByLabel('Choose a document').setInputFiles({ name: 'plants.md', mimeType: 'text/markdown', buffer: Buffer.from(source) });
  await expect(text(page).locator('p', { hasText: 'The chapter on' })).toHaveCount(names.length);
  await text(page).locator('p', { hasText: 'thyme' }).click();
  await shortcut(page, 'Mod+p');
  const status = page.getByTestId('preview-status');
  await expect(status).toHaveText(/^\d+ pages$/, { timeout: 50_000 });
  const mark = page.getByTestId('preview-mark');
  await expect(mark).toBeVisible();
  await expect(mark).toBeInViewport();
  const pages = page.getByTestId('preview-pages');
  const isBeside = await text(page).isVisible();
  if (isBeside) {
    await text(page).getByText('The chapter on amber').scrollIntoViewIfNeeded();
    await text(page).getByText('The chapter on amber').click({ position: { x: 20, y: 8 } });
    await expect.poll(() => pages.evaluate((box) => box.scrollTop)).toBeLessThan(200);
    await expect(mark).toBeInViewport();
  } else await pages.evaluate((box) => (box.scrollTop = 0));

  // The line with the third paragraph, counted from the mark of the first: its words say where it leads.
  const first = page.locator('.preview-page').first();
  await expect(first.locator('canvas')).toBeVisible();
  const box = (await first.boundingBox())!;
  await page.mouse.click(box.x + box.width * 0.4, box.y + box.height * 0.5);
  await expect(text(page)).toBeVisible();
  const at = await page.evaluate(() => getSelection()!.focusNode!.parentElement!.closest('p')!.textContent);
  expect(at).toMatch(/^The chapter on (birch|cedar|daisy|elder|fern) /);
  await page.keyboard.type('HERE');
  await expect(text(page).locator('p', { hasText: /HERE/ })).toBeInViewport();
  if (isBeside) await expect(mark).toBeInViewport();
});
