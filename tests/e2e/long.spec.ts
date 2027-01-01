import { expect, test } from '@playwright/test';
import { strToU8, zipSync } from 'fflate';
import { saved, text } from './helpers';

/** About 60 pages: 30 sections with text, formulas, equations, references, lists and footnotes. */
function longDocument() {
  const words = (text: string) => ({ type: 'text', text });
  const filler = 'The period of a pendulum grows with the size of its swing, which is easy to measure and hard to explain without an integral. ';
  const sections = Array.from({ length: 30 }, (_, i) => [
    { type: 'heading', attrs: { level: 1, id: `section${i}` }, content: [words(`Section ${i + 1}`)] },
    ...Array.from({ length: 7 }, (_, j) => ({
      type: 'paragraph',
      content: [words(filler.repeat(5)), { type: 'math_inline', attrs: { latex: `\\theta_{${i},${j}}^2` } }, words(' as in '), { type: 'cross_ref', attrs: { target: `equation${i}`, form: 'full' } }, words('. '), { type: 'footnote', content: [words('A note.')] }, words(` ${filler}`)],
    })),
    { type: 'math_block', attrs: { id: `equation${i}`, latex: '\\int_0^{\\pi/2} \\frac{d\\phi}{\\sqrt{1-k^2\\sin^2\\phi}}', numbered: true } },
    { type: 'bullet_list', content: Array.from({ length: 4 }, () => ({ type: 'list_item', content: [{ type: 'paragraph', content: [words(filler)] }] })) },
  ]).flat();
  const body = { type: 'doc', content: [{ type: 'title', content: [words('A long document')] }, ...sections] };
  return { format: 'modulo', formatVersion: 1, document: { schemaVersion: 1, settings: {}, bibliography: '', body } };
}

test('typing stays quick in a document of 50 and more pages', async ({ page }, { project }) => {
  await page.goto('/');
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Open a file' }).click();
  const buffer = Buffer.from(zipSync({ 'document.json': strToU8(JSON.stringify(longDocument())) }));
  await (await chooser).setFiles({ name: 'long.modulo', mimeType: 'application/octet-stream', buffer });
  await expect(text(page)).toContainText('Section 30');
  await text(page).locator('> p').nth(100).click();
  await page.evaluate(() => {
    const times: number[] = [];
    (window as unknown as { times: number[] }).times = times;
    document.querySelector('.sheet-text')!.addEventListener('beforeinput', () => {
      const start = performance.now();
      requestAnimationFrame(() => setTimeout(() => times.push(performance.now() - start)));
    }, true);
  });
  await page.keyboard.type('Forty letters typed in the middle of it.', { delay: 60 });
  const times = await page.evaluate(() => (window as unknown as { times: number[] }).times.sort((a, b) => a - b));
  const median = times[Math.floor(times.length / 2)]!;
  console.log(`${project.name}: a letter takes ${median.toFixed(0)} ms, the slowest ${times.at(-1)!.toFixed(0)} ms`);
  expect(median).toBeLessThan(80);
  await saved(page);
  await page.getByRole('button', { name: /Page preview/ }).click();
  await expect(page.getByTestId('preview-status')).not.toHaveText('Typesetting', { timeout: 40_000 });
  expect(await page.locator('.preview .is-error').allTextContents()).toEqual([]);
  await expect(page.getByTestId('preview-status')).toHaveText(/^\d+ pages$/, { timeout: 50_000 });
  expect(parseInt((await page.getByTestId('preview-status').textContent())!)).toBeGreaterThanOrEqual(50);
});
