import { expect, test } from '@playwright/test';
import { newPaper, text } from './helpers';

test('Tab moves the first line in, and Backspace or Shift Tab moves it back', async ({ page }) => {
  await newPaper(page);
  await page.keyboard.type('On indents');
  await page.keyboard.press('Enter');
  await page.keyboard.type('First');
  await page.keyboard.press('Enter');
  const last = text(page).locator('> p').last();
  const indent = () => last.evaluate((p) => parseFloat(getComputedStyle(p).textIndent));
  // Return alone never moves a line in.
  expect(await indent()).toBe(0);
  await page.keyboard.press('Tab');
  await page.keyboard.type('Second');
  await expect.poll(indent).toBeGreaterThan(5);
  await page.keyboard.press('Shift+Tab');
  await expect.poll(indent).toBe(0);
  await page.keyboard.press('Home');
  await page.keyboard.press('Tab');
  await expect.poll(indent).toBeGreaterThan(5);
  await page.keyboard.press('Backspace');
  await expect.poll(indent).toBe(0);
  await expect(last).toHaveText('Second');
});
