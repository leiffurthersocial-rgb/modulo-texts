import { expect, type Page } from '@playwright/test';

/** A 300 by 200 pixel picture, drawn here so that the tests need no files. */
export async function picture(page: Page): Promise<{ name: string; mimeType: string; buffer: Buffer }> {
  const data = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 300;
    canvas.height = 200;
    const context = canvas.getContext('2d')!;
    context.fillStyle = '#1f5c3f';
    context.fillRect(20, 20, 260, 160);
    return canvas.toDataURL('image/png').split(',')[1]!;
  });
  return { name: 'plot.png', mimeType: 'image/png', buffer: Buffer.from(data, 'base64') };
}

export const text = (page: Page) => page.locator('.sheet-text');
export const saved = (page: Page) => expect(page.locator('.save-state')).toHaveText('Saved');

/** Presses a shortcut with the key this browser takes for Cmd or Ctrl. */
export async function shortcut(page: Page, keys: string): Promise<void> {
  const mod = await page.evaluate(() => (/Mac|iP/.test(navigator.platform) ? 'Meta' : 'Control'));
  await page.keyboard.press(keys.replace('Mod', mod));
}

/** Opens a new paper with the cursor in its title, then goes on to the body. */
export async function newPaper(page: Page, title = 'On pendulums'): Promise<void> {
  await page.goto('/');
  await page.getByRole('button', { name: 'New paper' }).click();
  await expect(text(page)).toBeFocused();
  await page.keyboard.type(title);
  await text(page).locator('> p').last().click();
}

export async function insert(page: Page, name: string): Promise<void> {
  await page.getByRole('button', { name: 'Insert', exact: true }).click();
  await page.locator('.menu-item > span', { hasText: new RegExp(`^${name}$`) }).click();
}

export async function openMenu(page: Page, menu: string, name: string): Promise<void> {
  await page.getByRole('button', { name: menu, exact: true }).click();
  await page.locator('.menu-item > span', { hasText: new RegExp(`^${name}$`) }).click();
}

/** Until everything is drawn. Blocks take their real height only once they are on the screen, which moves what is below them. */
export const settled = (page: Page) => page.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))));
