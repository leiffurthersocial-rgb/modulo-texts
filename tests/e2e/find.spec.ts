import { expect, test } from '@playwright/test';
import { newPaper, openMenu, shortcut, text } from './helpers';

test('find and replace, with the cursor in the search field', async ({ page }) => {
  await newPaper(page);
  await page.keyboard.type('Heat');
  await page.keyboard.press('Enter');
  await page.keyboard.type('The heat and more heat.');
  await shortcut(page, 'Mod+Alt+s');
  const bar = page.getByRole('search', { name: 'Find and replace' });
  await page.keyboard.type('heat');
  await expect(bar.getByRole('status')).toHaveText('1 of 3');
  await expect(text(page).locator('.found')).toHaveCount(3);
  await page.keyboard.press('Enter');
  await expect(bar.getByRole('status')).toHaveText('2 of 3');
  await bar.getByLabel('Replace with').fill('warmth');
  await bar.getByRole('button', { name: 'Replace', exact: true }).click();
  await expect(text(page)).toContainText('The warmth and more heat.');
  await bar.getByRole('button', { name: 'All', exact: true }).click();
  await expect(bar.getByRole('status')).toHaveText('2 replaced');
  await expect(text(page)).toContainText('The warmth and more warmth.');
  await page.keyboard.press('Escape');
  await expect(bar).toHaveCount(0);
  await expect(text(page).locator('.found')).toHaveCount(0);
  await shortcut(page, 'Mod+z');
  await expect(text(page)).toContainText('The warmth and more heat.');
});

test('a section moved in front of a heading stays what it is', async ({ page }) => {
  await newPaper(page);
  for (const line of ['# One', 'First.', '# Two', 'Second.']) {
    await page.keyboard.type(line);
    await page.keyboard.press('Enter');
  }
  // An arrow key within the same frame as Return would skip a line, as Chromium hasn't drawn the new one yet. Nobody is that fast.
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
  // From the start of "Second." to the start of the empty line below it.
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('Home');
  await page.keyboard.press('Shift+ArrowDown');
  await shortcut(page, 'Mod+x');
  await text(page).locator('h1', { hasText: 'Two' }).click();
  await page.keyboard.press('Home');
  await shortcut(page, 'Mod+v');
  await expect(text(page).locator('h1[data-id]')).toHaveText(['One', 'Two']);
  await expect(text(page).locator('> p').nth(1)).toHaveText('Second.');
});

test('a file that was saved is announced, and BibTeX can be pasted for a source', async ({ page, isMobile }) => {
  await newPaper(page);
  await page.keyboard.type('Saved');
  if (!isMobile) {
    const download = page.waitForEvent('download');
    await openMenu(page, 'More', 'Save as Markdown');
    await download;
    await expect(page.locator('.toast')).toContainText('is in your downloads');
  }
  await openMenu(page, 'Insert', 'Sources and citations');
  const field = page.getByLabel('Add by DOI, or paste BibTeX');
  // Through the real clipboard: cut from the field with all sources, which empties it.
  await page.getByText('Edit everything as BibTeX').click();
  const all = page.getByLabel('BibTeX', { exact: true });
  await all.fill('@book{newton,\n author={Newton,\nIsaac}, title={Opticks}, year={1704}}');
  await shortcut(page, 'Mod+a');
  await shortcut(page, 'Mod+x');
  await expect(page.locator('.source-list')).toHaveCount(0);
  await field.click();
  await shortcut(page, 'Mod+v');
  await expect(page.getByText('Added: Newton, 1704.')).toBeVisible();
  await page.getByRole('button', { name: /^Remove Newton/ }).click();
  await expect(page.locator('.source-list')).toHaveCount(0);
});
