import { expect, test } from '@playwright/test';
import { insert, newPaper, saved, shortcut, text } from './helpers';

// What people who tried the app ran into.

test('the arrow keys stop at an abstract that is still empty', async ({ page }) => {
  await newPaper(page);
  await page.getByRole('button', { name: 'Style', exact: true }).first().click();
  await page.locator('.menu-item', { hasText: 'Abstract' }).first().click();
  await text(page).locator('h1').click();
  await page.keyboard.press('ArrowDown');
  await page.keyboard.type('In short');
  await expect(text(page).locator('[data-front="abstract"]')).toHaveText('In short');
  await text(page).locator('> p').last().click();
  await page.keyboard.type('Body');
  await expect(text(page).locator('> p').last()).toHaveText('Body');
});

test('a row added to a table is the one that is written in and deleted', async ({ page }) => {
  await newPaper(page);
  await insert(page, 'Table');
  const table = async (name: string) => {
    await page.getByRole('button', { name: 'Table', exact: true }).click();
    await page.locator('.menu-item > span', { hasText: new RegExp(`^${name}$`) }).click();
  };
  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab');
  await page.keyboard.type('1,27');
  await table('Add row below');
  await page.keyboard.type('new');
  await expect(text(page).locator('tr').nth(2)).toHaveText('new');
  await expect(text(page).locator('tr').nth(1)).toHaveText('1,27');
  await table('Delete row');
  await expect(text(page).locator('tr')).toHaveCount(3);
  await expect(text(page).locator('tr').nth(1)).toHaveText('1,27');
});

test('undo after a new look brings the old look back, and leaves the text alone', async ({ page }) => {
  await newPaper(page);
  await page.keyboard.type('Some words');
  const sheet = page.locator('.sheet');
  const before = await sheet.getAttribute('data-template');
  await shortcut(page, 'Mod+k');
  await page.keyboard.type('settings');
  await page.keyboard.press('Enter');
  await page.getByText('Report', { exact: true }).click();
  await expect(sheet).not.toHaveAttribute('data-template', before!);
  await page.keyboard.press('Escape');
  await text(page).locator('> p').last().click();
  await shortcut(page, 'Mod+z');
  await expect(sheet).toHaveAttribute('data-template', before!);
  await expect(text(page).locator('> p').last()).toHaveText('Some words');
  await saved(page);
  await page.reload();
  await expect(sheet).toHaveAttribute('data-template', before!);
});

test('an @ from the menu leaves no trace when nothing is chosen', async ({ page }) => {
  await newPaper(page);
  await page.keyboard.type('See');
  await insert(page, 'Cross-reference');
  await expect(page.locator('.suggest')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(text(page).locator('> p').last()).toHaveText('See');
});
