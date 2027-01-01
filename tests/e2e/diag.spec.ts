import { test } from '@playwright/test';

// Temporary: finds out why the picture button does nothing in desktop WebKit.
for (const way of ['click', 'slow', 'dispatch', 'narrow'] as const) {
  test(`diag ${way}`, async ({ page }, { project }) => {
    test.skip(project.name !== 'webkit');
    page.on('pageerror', (error) => console.log(`DIAG ${way} error ${error.message}`));
    if (way === 'narrow') await page.setViewportSize({ width: 834, height: 1100 });
    await page.goto('/');
    const first = page.waitForEvent('filechooser');
    await page.getByRole('button', { name: 'Open a file' }).click();
    await (await first).setFiles({ name: 'a.md', mimeType: 'text/plain', buffer: Buffer.from('# A\n\nText\n\n![Cap](placeholder)\n') });
    const button = page.getByRole('button', { name: 'Add the picture' });
    await button.waitFor();
    await page.evaluate(() => {
      const log: string[] = [];
      (window as unknown as { log: string[] }).log = log;
      for (const name of ['pointerdown', 'mousedown', 'mouseup', 'click', 'focusin', 'focusout']) document.addEventListener(name, (e) => log.push(`${name}:${(e.target as HTMLElement).tagName}.${(e.target as HTMLElement).className}`), true);
      const own = HTMLInputElement.prototype.click;
      HTMLInputElement.prototype.click = function () { log.push(`picker active=${navigator.userActivation?.isActive} connected=${this.isConnected}`); own.call(this); };
    });
    const chooser = page.waitForEvent('filechooser', { timeout: 4000 }).then(() => 'opened', () => 'nothing');
    if (way === 'dispatch') await button.dispatchEvent('click');
    else await button.click(way === 'slow' ? { delay: 200 } : {});
    console.log(`DIAG ${way}: ${await chooser}; ${await page.evaluate(() => (window as unknown as { log: string[] }).log.join(' | '))}`);
  });
}
