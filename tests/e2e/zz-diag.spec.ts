import { test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { text } from './helpers';

for (let n = 0; n < 60; n++) test(`diag ${n}`, async ({ page }) => {
  await page.addInitScript(() => {
    const log: string[] = ((window as unknown as { log: string[] }).log = []);
    const name = (x: EventTarget | null) => x instanceof Element ? `${x.tagName}.${x.className}` : String(x);
    for (const type of ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click', 'pointercancel', 'blur', 'focusin', 'scroll'])
      window.addEventListener(type, (e) => log.push(`${Math.round(performance.now())} ${type} ${name(e.target)} ${e instanceof MouseEvent ? `${e.clientX},${e.clientY}` : ''} top=${Math.round(document.querySelector('.image-missing')?.getBoundingClientRect().top ?? -1)}`), true);
    new MutationObserver((list) => list.forEach((m) => [...m.addedNodes, ...m.removedNodes].forEach((x) => x instanceof Element && (x.matches('.image-missing, figure, .banner, input[type=file]') || x.querySelector('.image-missing')) && log.push(`${Math.round(performance.now())} ${[...m.addedNodes].includes(x) ? '+' : '-'} ${name(x)}`)))).observe(document, { childList: true, subtree: true });
    const click = HTMLInputElement.prototype.click;
    HTMLInputElement.prototype.click = function () { log.push(`${Math.round(performance.now())} input.click connected=${this.isConnected} active=${navigator.userActivation?.isActive}`); click.call(this); };
  });
  const rules = readFileSync('public/modulo-rules.md', 'utf8');
  await page.goto('/');
  const first = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Open a file' }).click();
  await (await first).setFiles({ name: 'p.modulo', mimeType: 'application/octet-stream', buffer: Buffer.from(/````modulo\n([^]*?)\n````/.exec(rules)![1]!) });
  await text(page).locator('.math-block[data-number="(2)"] .katex').waitFor();
  const chooser = page.waitForEvent('filechooser', { timeout: 6000 }).then(() => true, () => false);
  await page.getByRole('button', { name: 'Add the picture' }).click();
  const ok = await chooser;
  const log = await page.evaluate(() => (window as unknown as { log: string[] }).log);
  if (!ok || n === 0) console.log(`DIAG ${n} ${ok ? 'ok' : 'LOST'}\n  ` + log.slice(-45).join('\n  '));
  if (!ok) throw new Error('lost');
});
