import { expect, test } from '@playwright/test';
import { text } from './helpers';

// Temporary: finds out why typing is slow in desktop WebKit only.
for (const [name, css, width] of [['plain', '', 1280], ['narrow', '', 834], ['no mark', '.margin-mark{display:none}', 1280], ['no shadow', '*{box-shadow:none !important}', 1280], ['no math', '.katex{display:none !important}', 1280], ['all shown', '.sheet-text>*{content-visibility:visible !important}', 1280], ['no caret', '*{caret-color:transparent !important}', 1280], ['mouse away', 'MOUSE', 1280], ['tools off', '.bar{display:none}', 1280]] as const) {
  test(`diag ${name}`, async ({ page }, { project }) => {
    test.skip(project.name !== 'webkit');
    await page.setViewportSize({ width, height: 720 });
    await page.goto('/');
    const chooser = page.waitForEvent('filechooser');
    await page.getByRole('button', { name: 'Open a file' }).click();
    const filler = 'The period of a pendulum grows with the size of its swing, which is easy to measure and hard to explain without an integral. ';
    const md = Array.from({ length: 30 }, (_, i) => `# Section ${i + 1}\n\n${`${filler.repeat(5)}$\\theta_{${i}}^2$ as in @eq-${i}. ^[A note.] ${filler}\n\n`.repeat(7)}$$\n\\int_0^1 x\n$$ {#eq-${i}}\n\n- ${filler}\n- ${filler}\n`).join('\n');
    await (await chooser).setFiles({ name: 'long.md', mimeType: 'text/plain', buffer: Buffer.from(md) });
    await expect(text(page)).toContainText('Section 30');
    await page.addStyleTag({ content: css === 'MOUSE' ? '' : css });
    await text(page).locator('> p').nth(100).click();
    if (css === 'MOUSE') await page.mouse.move(2, 2);
    await page.evaluate(() => {
      const log: number[][] = [];
      (window as unknown as { log: number[][] }).log = log;
      const sheet = document.querySelector<HTMLElement>('.sheet-text')!;
      document.addEventListener('keydown', () => {
        const start = performance.now();
        const at: number[] = [];
        sheet.addEventListener('input', () => at.push(performance.now() - start), { once: true });
        requestAnimationFrame(() => {
          at.push(performance.now() - start);
          void sheet.offsetHeight;
          at.push(performance.now() - start);
          setTimeout(() => { at.push(performance.now() - start); log.push(at); });
        });
      }, true);
    });
    await page.keyboard.type('Thirty letters in the middle..', { delay: 60 });
    const log = await page.evaluate(() => (window as unknown as { log: number[][] }).log);
    const median = (i: number) => Math.round(log.map((l) => l[i]!).sort((a, b) => a - b)[log.length >> 1]!);
    console.log(`DIAG ${name}: input ${median(0)}, frame ${median(1)}, layout ${median(2)}, painted ${median(3)}`);
  });
}
