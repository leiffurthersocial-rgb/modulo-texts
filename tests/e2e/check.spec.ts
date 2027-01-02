import { expect, test } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.goto('/check.html?runs=3');
  await expect(page.getByRole('heading', { name: 'iPad check' })).toBeVisible();
});

test('compiles a 50+ page PDF repeatedly and shows a page of it', async ({ page }) => {
  await page.getByRole('button', { name: 'Run PDF test' }).click();
  const result = page.getByTestId('pdf-result');
  await expect(result).toContainText('Passed', { timeout: 50_000 });
  const pages = Number(/(\d+) pages/.exec((await result.textContent())!)![1]);
  expect(pages).toBeGreaterThanOrEqual(50);
  const painted = await page.getByTestId('pdf-page').evaluate((canvas: HTMLCanvasElement) => {
    const { data } = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height);
    let dark = 0;
    for (let i = 0; i < data.length; i += 4) if (data[i]! < 100) dark++;
    return dark;
  });
  expect(painted).toBeGreaterThan(1000);
});

test('the downloaded file is a PDF', async ({ page, isMobile }) => {
  test.skip(isMobile, 'the iPad uses the share sheet');
  await page.getByRole('button', { name: 'Run PDF test' }).click();
  await expect(page.getByTestId('pdf-result')).toContainText('Passed', { timeout: 50_000 });
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download PDF' }).click();
  const file = await download;
  expect(file.suggestedFilename()).toBe('modulo-check.pdf');
  const chunks: Buffer[] = [];
  for await (const chunk of await file.createReadStream()) chunks.push(chunk as Buffer);
  expect(Buffer.concat(chunks).subarray(0, 5).toString()).toBe('%PDF-');
});

test('tells you when an earlier run was cut off', async ({ page }) => {
  await page.evaluate(() =>
    localStorage.setItem('modulo-check-run', JSON.stringify({ done: 7, total: 20, note: '180 MB' })),
  );
  await page.reload();
  await expect(page.getByTestId('pdf-result')).toContainText('closed the page after 7 of 20');
});

test('ticks off shortcuts as they arrive', async ({ page }) => {
  await page.keyboard.press('Meta+KeyK');
  await expect(page.getByTestId('shortcut-Cmd+K')).toHaveAttribute('data-arrived', 'true');
  await expect(page.getByTestId('shortcut-Cmd+B')).toHaveAttribute('data-arrived', 'false');
  await page.keyboard.press('Meta+KeyJ');
  await expect(page.locator('textarea').last()).toHaveValue(/Other shortcuts that arrived: Cmd\+J/);
});

test('Return starts a new line below', async ({ page }) => {
  await page.getByTestId('editor').locator('[contenteditable]').click();
  await page.keyboard.type('teh');
  await page.keyboard.press('Enter');
  await page.keyboard.type('next');
  await expect(page.getByTestId('editor-result')).toContainText('Passed');
});

test('opens a .modulo file and refuses anything else', async ({ page }) => {
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download sample' }).click();
  const path = await (await download).path();
  await page.getByTestId('open-modulo').setInputFiles({
    name: 'sample.modulo',
    mimeType: 'application/octet-stream',
    buffer: (await import('node:fs')).readFileSync(path),
  });
  await expect(page.getByTestId('file-result')).toContainText('Passed');
  await page.getByTestId('open-any').setInputFiles({ name: 'x.txt', mimeType: 'text/plain', buffer: Buffer.from('no') });
  await expect(page.getByTestId('file-result')).toContainText('This is not a Modulo file.');
});

test('the report collects the results', async ({ page }) => {
  await page.keyboard.press('Meta+KeyK');
  await expect(page.getByLabel('Report')).toHaveValue(/Shortcuts that arrived: Cmd\+K/);
});

test('fits a narrow window and keeps buttons large enough to tap', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  for (const button of await page.getByRole('button').all()) {
    // Firefox works the height out from two positions, which can give 43.9999.
    expect(Math.round((await button.boundingBox())!.height * 100) / 100).toBeGreaterThanOrEqual(44);
  }
});

test('the automatic checks run through, and the report has them all', async ({ page }) => {
  test.slow();
  await page.route('https://api.crossref.org/**', (route) => route.abort());
  await page.getByRole('button', { name: 'Run all checks' }).click();
  await expect(page.getByTestId('automatic-result')).toHaveText('All done, nothing failed.', { timeout: 120_000 });
  const rows = page.locator('.checks').first().locator('li');
  await expect(rows).toHaveCount(17);
  await expect(rows.filter({ hasText: 'Editing' })).toHaveAttribute('data-status', 'passed');
  await expect(page.getByLabel('Report')).toHaveValue(/PDF, Journal: Passed\. \d pages?/);
  await expect(page.getByLabel('Report')).toHaveValue(/Sources by DOI: Note/);
  await expect(page.locator('.stage')).toBeEmpty();
});

test('the typing list ticks itself off', async ({ page }) => {
  await page.getByTestId('editor').locator('[contenteditable]').click();
  await page.keyboard.type('a **bold** word');
  await expect(page.getByTestId('task-Bold')).toHaveAttribute('data-status', 'passed');
  await page.keyboard.press('Enter');
  await page.keyboard.type('```');
  await page.keyboard.press('Enter');
  await page.keyboard.type('code');
  for (let i = 0; i < 3; i++) await page.keyboard.press('Enter');
  await expect(page.getByTestId('task-Out of a code box')).toHaveAttribute('data-status', 'open');
  await page.keyboard.type('text');
  await expect(page.getByTestId('task-Out of a code box')).toHaveAttribute('data-status', 'passed');
  await expect(page.getByTestId('task-Heading')).toHaveAttribute('data-status', 'open');
});
