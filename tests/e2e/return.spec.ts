import { expect, test } from '@playwright/test';
import { newPaper, text } from './helpers';

const long = 'Nothing else is said about the plant here. '.repeat(9);

// On an iPad, Safari handles Return itself, and the editor works out afterwards what happened.
for (const [name, words] of [['short', (i: number) => `line ${i}`], ['long', (i: number) => `line ${i} ${long}end`]] as const) {
  for (const way of ['typed', 'inserted'] as const) {
    test(`Return and ${name} text ${way} right after it keep every paragraph`, async ({ page }) => {
      await newPaper(page);
      await page.evaluate(() => {
        const log: string[] = ((window as unknown as { log: string[] }).log = []);
        const start = performance.now();
        const sheet = document.querySelector('.sheet-text')!;
        for (const type of ['keydown', 'beforeinput', 'input']) {
          sheet.addEventListener(type, (event) => {
            const detail = event instanceof KeyboardEvent ? event.key : (event as InputEvent).inputType;
            if (detail !== 'insertText' || type !== 'input') log.push(`${Math.round(performance.now() - start)} ${type} ${detail}${event.defaultPrevented ? ' stopped' : ''} p=${sheet.querySelectorAll(':scope > p').length}`);
          }, { capture: type !== 'input' });
        }
      });
      const lines = Array.from({ length: way === 'typed' && name === 'long' ? 3 : 12 }, (_, i) => words(i));
      for (const [i, line] of lines.entries()) {
        if (i) await page.keyboard.press('Enter');
        if (way === 'typed') await page.keyboard.type(line);
        else await page.keyboard.insertText(line);
      }
      await page.waitForTimeout(500);
      const shown = (all: string[]) => all.map((line) => (line.length > 20 ? `${line.slice(0, 8)}… ${line.length}` : line));
      const got = await text(page).locator('> p').allInnerTexts();
      const log = await page.evaluate(() => (window as unknown as { log: string[] }).log.slice(0, 60).join('\n'));
      expect(shown(got), log).toEqual(shown(lines));
    });
  }
}
