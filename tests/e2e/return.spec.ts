import { expect, test } from '@playwright/test';
import { newPaper, saved, text } from './helpers';

// On an iPad, Safari handles Return itself, and the editor works out afterwards what happened.
// Only real keys show this: text that a test inserts without keys makes that engine skip the next Return.
test('Return and text typed right after it keep every paragraph, also after a reload', async ({ page }) => {
  await newPaper(page);
  const lines = Array.from({ length: 14 }, (_, i) => `line ${i}${i % 5 === 4 ? ' with many more words in it, so that it goes on below and ends there.' : ''}`);
  for (const [i, line] of lines.entries()) {
    if (i) await page.keyboard.press('Enter');
    await page.keyboard.type(line);
  }
  // Not the text as it is drawn: what is off the screen isn't.
  const paragraphs = () => text(page).locator('> p').allTextContents();
  await expect.poll(paragraphs).toEqual(lines);
  await saved(page);
  await page.reload();
  await expect.poll(paragraphs).toEqual(lines);
});
