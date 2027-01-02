import { expect, test, type Page } from '@playwright/test';
import { insert, newPaper, shortcut, text } from './helpers';

const bar = (page: Page) => page.getByRole('toolbar', { name: 'Table tools' });
const tool = (page: Page, name: string) => bar(page).getByRole('button', { name, exact: true });
const rows = (page: Page) => text(page).locator('tr').evaluateAll((all) => all.map((row) => [...row.children].map((cell) => cell.textContent).join('|')));

async function tableWith(page: Page, ...cells: string[]): Promise<void> {
  await newPaper(page);
  await page.keyboard.type('Before the table.');
  await page.keyboard.press('Enter');
  await insert(page, 'Table');
  for (const [i, cell] of cells.entries()) {
    if (i) await page.keyboard.press('Tab');
    await page.keyboard.type(cell);
  }
}

test('rows and columns are added, moved, aligned and deleted right at the table', async ({ page }) => {
  await tableWith(page, 'A', 'B', 'C', 'a', 'b', 'c', 'd', 'e', 'f');
  await tool(page, 'Move row up').click();
  expect(await rows(page)).toEqual(['A|B|C', 'd|e|f', 'a|b|c']);
  await tool(page, 'Move column to the left').click();
  expect(await rows(page)).toEqual(['A|C|B', 'd|f|e', 'a|c|b']);
  await tool(page, 'Align right').click();
  await expect(tool(page, 'Align right')).toHaveAttribute('aria-pressed', 'true');
  expect(await text(page).locator('tr > :nth-child(2)').evaluateAll((all) => all.map((cell) => getComputedStyle(cell).textAlign))).toEqual(['right', 'right', 'right']);
  await tool(page, 'Delete column').click();
  expect(await rows(page)).toEqual(['A|B', 'd|e', 'a|b']);
  for (let n = 0; n < 2; n++) await shortcut(page, 'Mod+z');
  expect(await rows(page)).toEqual(['A|C|B', 'd|f|e', 'a|c|b']);
});

test('the button for another row stays under the finger, and the cursor goes along', async ({ page }) => {
  await tableWith(page, 'A');
  const add = tool(page, 'Add row below');
  const before = await add.boundingBox();
  for (let n = 1; n <= 3; n++) {
    await add.click();
    await page.keyboard.type(String(n));
  }
  expect(await rows(page)).toEqual(['A||', '1||', '2||', '3||', '||', '||']);
  const after = await add.boundingBox();
  expect(Math.abs(after!.y - before!.y)).toBeLessThan(2);
  // Typed letters may widen the table a little, and the bar stays in the middle of it.
  expect(Math.abs(after!.x - before!.x)).toBeLessThan(20);
});

test('the line right above the table can still be tapped', async ({ page }) => {
  await tableWith(page, 'A');
  const line = text(page).locator('p', { hasText: 'Before the table.' });
  const [box, own] = [await bar(page).boundingBox(), await line.boundingBox()];
  expect(box!.y + box!.height).toBeLessThanOrEqual(own!.y);
  await line.click();
  await expect(bar(page)).toHaveCount(0);
});

test('two cells become one and two again', async ({ page }) => {
  await tableWith(page, 'A', 'B');
  await page.keyboard.press('Shift+Tab');
  await tool(page, 'Merge with the cell on the right').click();
  await expect(text(page).locator('tr').first().locator('th')).toHaveCount(2);
  await tool(page, 'Split cell').click();
  await expect(text(page).locator('tr').first().locator('th')).toHaveCount(3);
});

test('the bar is only there in a table, and never on top of the line being written', async ({ page }) => {
  await tableWith(page, 'A');
  await expect(bar(page)).toBeVisible();
  for (let n = 0; n < 40; n++) await page.keyboard.press(process.platform === 'darwin' ? 'Meta+Enter' : 'Control+Enter');
  await page.keyboard.type('last');
  const line = text(page).locator('td', { hasText: 'last' });
  await expect(line).toBeInViewport({ ratio: 0.8 });
  await expect(bar(page)).toBeInViewport({ ratio: 1 });
  const [box, own] = [await bar(page).boundingBox(), await line.boundingBox()];
  expect(box!.y + box!.height <= own!.y || own!.y + own!.height <= box!.y).toBe(true);
  await text(page).locator('p', { hasText: 'Before the table.' }).click();
  await expect(bar(page)).toHaveCount(0);
});
