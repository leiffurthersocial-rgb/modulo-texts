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
  await page.getByRole('radio', { name: 'Report' }).click();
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

test('the view goes along with a new picture', async ({ page }) => {
  await newPaper(page);
  for (let i = 0; i < 12; i++) { await page.keyboard.type('A line'); await page.keyboard.press('Enter'); }
  const bytes = await page.evaluate(async () => {
    const canvas = Object.assign(document.createElement('canvas'), { width: 800, height: 700 });
    canvas.getContext('2d')!.fillRect(50, 50, 600, 500);
    return canvas.toDataURL('image/png').split(',')[1]!;
  });
  const chooser = page.waitForEvent('filechooser');
  await insert(page, 'Figure');
  await (await chooser).setFiles({ name: 'plot.png', mimeType: 'image/png', buffer: Buffer.from(bytes, 'base64') });
  await expect(page.locator('figure img')).toBeVisible();
  await expect(page.locator('figcaption, figure [data-number]').last()).toBeInViewport();
});

test('equations of several lines have one number', async ({ page }) => {
  await newPaper(page);
  await page.keyboard.type('$$ ');
  await page.keyboard.type('\\begin{align} a &= b \\\\ c &= d \\end{align}');
  await page.keyboard.press('Enter');
  await expect(page.locator('.math-block .katex-tag')).toBeHidden();
});

test('a formula can be typed as in Word', async ({ page }) => {
  await newPaper(page);
  await page.keyboard.type('$$ ');
  const field = page.getByRole('textbox', { name: 'Formula source' });
  await page.keyboard.type('T = 2 pi sqrt(l/g)');
  await expect(field).toHaveValue('T = 2 pi sqrt(l/g)');
  await expect(page.locator('.math-block .sqrt')).toBeVisible();
  await page.keyboard.press('Enter');
  await page.keyboard.type('and $x^10$ ');
  await page.locator('.math-block').click();
  await expect(field).toHaveValue('T = 2 \\pi \\sqrt{l/g}');
  await page.keyboard.press('Escape');
  await expect(page.locator('.math-inline annotation')).toHaveText('x^{10}');
});

test('a citation gets a page and its author, and can be exchanged', async ({ page }) => {
  await newPaper(page);
  await shortcut(page, 'Mod+k');
  await page.keyboard.type('sources and');
  await page.keyboard.press('Enter');
  await page.getByText('Edit everything as BibTeX').click();
  await page.getByLabel('BibTeX', { exact: true }).fill('@book{newton, author={Newton, Isaac}, title={Opticks}, year={1704}}\n@book{hooke, author={Hooke, Robert}, title={Micrographia}, year={1665}}');
  await page.getByRole('button', { name: /Opticks/ }).click();
  const cite = text(page).locator('[data-cite]');
  await expect(cite).toHaveAttribute('data-text', '[1]');
  await cite.click();
  const bar = page.getByRole('toolbar', { name: 'Citation' });
  await bar.getByLabel('Page').fill('12-14');
  await expect(cite).toHaveAttribute('data-text', '[1, pp.\u00a012–14]');
  await bar.getByRole('button', { name: 'Name in the sentence' }).click();
  await expect(cite).toHaveAttribute('data-text', 'Newton\u00a0[1, pp.\u00a012–14]');
  await bar.getByLabel('Page').press('Enter');
  await page.keyboard.type(' wrote');
  await expect(text(page)).toContainText('wrote');
  await cite.click();
  await bar.getByRole('button', { name: 'Cite another' }).click();
  await page.locator('.suggest .option', { hasText: 'Hooke' }).click();
  await expect(cite).toHaveCount(1);
  await expect(cite).toHaveAttribute('data-cite', 'hooke');
});

test('a reference to something deleted can be repaired where it stands', async ({ page }) => {
  await newPaper(page);
  await page.keyboard.type('# One');
  await page.keyboard.press('Enter');
  await page.keyboard.type('# Two');
  await page.keyboard.press('Enter');
  await page.keyboard.type('See @one');
  await page.keyboard.press('Enter');
  const reference = text(page).locator('[data-ref]');
  await expect(reference).toHaveAttribute('data-text', /Section/);
  await text(page).locator('h1', { hasText: 'One' }).click({ clickCount: 3 });
  await page.keyboard.press('Backspace');
  await page.keyboard.press('Backspace');
  await expect(reference).toHaveAttribute('data-text', 'missing reference');
  await reference.click();
  await page.getByRole('button', { name: 'Refer to another' }).click();
  await page.locator('.suggest .option', { hasText: 'Two' }).click();
  await expect(reference).toHaveAttribute('data-text', 'Section\u00a01');
});

test('a source is typed in by hand, starting from a name that isn’t known', async ({ page }) => {
  await newPaper(page);
  await page.keyboard.type('As shown by @orr');
  await page.locator('.suggest .option', { hasText: 'Add “orr” as a source' }).click();
  await page.getByLabel('Authors').fill('Jane Orr');
  await page.getByLabel('Title').fill('Slow heat');
  await page.getByRole('textbox', { name: 'Year' }).fill('2021');
  await page.getByRole('button', { name: 'Add this source' }).click();
  await page.locator('.source-list button', { hasText: 'Slow heat' }).click();
  await expect(text(page).locator('[data-cite="orr2021"]')).toHaveAttribute('data-text', '[1]');
});

test('a document is duplicated, and opens where the cursor was', async ({ page }) => {
  await newPaper(page);
  await page.keyboard.type('First line.');
  await page.keyboard.press('Enter');
  await page.keyboard.type('Second line.');
  await expect(page.locator('.save-state')).toHaveText('Saved');
  await page.reload();
  await expect(text(page)).toContainText('Second line.');
  await page.keyboard.type(' And on.');
  await expect(text(page)).toContainText('Second line. And on.');
  await expect(page.locator('.save-state')).toHaveText('Saved');
  await page.getByRole('button', { name: 'All documents' }).click();
  await page.getByRole('button', { name: 'Duplicate On pendulums' }).click();
  await expect(page.getByText('This is a copy.')).toBeVisible();
  await expect(text(page)).toContainText('Second line. And on.');
  await page.getByRole('button', { name: 'All documents' }).click();
  await expect(page.locator('.document-title')).toHaveText(['On pendulums (copy)', 'On pendulums']);
});

test('one heading goes without a number', async ({ page }) => {
  await newPaper(page);
  for (const name of ['One', 'Thanks', 'Two']) {
    await page.keyboard.type(`# ${name}`);
    await page.keyboard.press('Enter');
  }
  await text(page).locator('h1', { hasText: 'Thanks' }).click();
  await shortcut(page, 'Mod+k');
  await page.keyboard.type('without a number');
  await page.keyboard.press('Enter');
  await expect(text(page).locator('h1', { hasText: 'Two' })).toHaveAttribute('data-number', /2/);
  await expect(text(page).locator('h1', { hasText: 'Thanks' })).not.toHaveAttribute('data-number', /./);
});
