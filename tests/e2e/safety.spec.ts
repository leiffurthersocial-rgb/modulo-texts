import { expect, test, type Page } from '@playwright/test';
import { newPaper, saved, text } from './helpers';

/** Makes every write to the documents fail (or wait) while `window.fault` says so. */
const withFaults = (page: Page) => page.addInitScript(() => {
  const real = IDBObjectStore.prototype.put;
  IDBObjectStore.prototype.put = function (...args) {
    if ((window as unknown as { fault?: boolean }).fault && this.name === 'contents') throw new DOMException('The disk is full.', 'QuotaExceededError');
    return real.apply(this, args);
  };
});
const fault = (page: Page, on: boolean) => page.evaluate((on) => void ((window as unknown as { fault: boolean }).fault = on), on);
const fillLocalStorage = (page: Page) => page.evaluate(() => {
  for (let part = 'x'.repeat(1 << 20), i = 0; part.length; i++) {
    try { localStorage.setItem(`other${i}`, part); } catch { part = part.slice(0, part.length >> 1); }
  }
});
/** Changes the saved document behind the app's back, as another device or a broken window might. */
const changeElsewhere = (page: Page) => page.evaluate(() => new Promise<void>((done) => {
  const id = location.hash.split('/').pop()!;
  indexedDB.open('modulo-texts').onsuccess = (event) => {
    const db = (event.target as IDBOpenDBRequest).result;
    const tx = db.transaction('info', 'readwrite');
    tx.objectStore('info').get(id).onsuccess = (found) => void tx.objectStore('info').put({ ...(found.target as IDBRequest).result, revision: 99 });
    tx.oncomplete = () => { db.close(); done(); };
  };
}));
const leave = (page: Page) => page.getByRole('button', { name: 'All documents' }).click();
const openVersions = async (page: Page) => {
  await page.getByRole('button', { name: 'More', exact: true }).click();
  await page.locator('.menu-item > span', { hasText: 'Earlier versions' }).click();
};
const takeOver = (page: Page) => page.getByRole('button', { name: 'Edit here instead' });

test('after a conflict, what was typed is found again under Earlier versions', async ({ page }) => {
  await newPaper(page);
  await saved(page);
  await changeElsewhere(page);
  await page.keyboard.type('Text in conflict');
  await expect(page.locator('.banner')).toContainText('changed somewhere else');
  await page.keyboard.type(' and more');
  await page.reload();
  await expect(page.locator('.banner')).toContainText('Earlier versions');
  await openVersions(page);
  await page.getByRole('button', { name: 'Restore', exact: true }).first().click();
  await expect(text(page)).toContainText('Text in conflict and more');
});

test('a conflict can be solved with a new document', async ({ page }) => {
  await newPaper(page);
  await saved(page);
  await changeElsewhere(page);
  await page.keyboard.type('Mine');
  await page.getByRole('button', { name: 'Keep mine as a new document' }).click();
  await expect(page.locator('.banner')).toHaveCount(0);
  await expect(text(page)).toContainText('Mine');
  await leave(page);
  await expect(page.locator('.documents li')).toHaveCount(2);
});

test('the newest text moves along when another window takes over, also after a double click', async ({ page, context }) => {
  await newPaper(page);
  await saved(page);
  const other = await context.newPage();
  await other.goto(page.url());
  await expect(other.locator('.banner')).toContainText('open in another window');
  await page.bringToFront();
  await page.keyboard.type('Typed just now');
  await takeOver(other).dblclick();
  await expect(text(other)).toContainText('Typed just now');
  await expect(other.locator('.banner')).toHaveCount(0);
  await expect(page.locator('.banner')).toContainText('open in another window');
  await text(other).locator('> p').last().click();
  await other.keyboard.press('End');
  await other.keyboard.type(', then here');
  await saved(other);
  // And back again.
  await takeOver(page).click();
  await expect(text(page)).toContainText('Typed just now, then here');
  await page.close();
  await takeOver(other).click();
  await expect(other.locator('.banner')).toHaveCount(0);
  await leave(other);
  await other.locator('.documents a').click();
  await expect(text(other)).toHaveAttribute('contenteditable', 'true');
});

test('a window that is only for reading changes nothing', async ({ page, context }) => {
  await newPaper(page);
  await saved(page);
  const other = await context.newPage();
  await other.goto(page.url());
  await expect(takeOver(other)).toBeVisible();
  await other.getByRole('button', { name: 'Insert', exact: true }).click();
  await other.locator('.menu-item > span', { hasText: /^Table$/ }).click({ force: true });
  await expect(text(other).locator('table')).toHaveCount(0);
});

test('when saving fails, the text survives a reload', async ({ page }) => {
  await withFaults(page);
  await newPaper(page);
  await saved(page);
  await fault(page, true);
  await page.keyboard.type('Precious');
  await expect(page.locator('.banner')).toContainText('can’t be saved on this device right now');
  await page.reload();
  await expect(text(page)).toContainText('Precious');
  await expect(page.locator('.banner')).toContainText('brought back');
  await saved(page);
});

test('when the text is safe nowhere, leaving asks first', async ({ page }) => {
  await withFaults(page);
  await newPaper(page);
  await saved(page);
  await fillLocalStorage(page);
  await fault(page, true);
  await page.keyboard.type('Precious');
  await expect(page.locator('.banner')).toContainText('can’t be saved');
  const asked = page.waitForEvent('dialog');
  const clicked = leave(page);
  await (await asked).dismiss();
  await clicked;
  await expect(text(page)).toContainText('Precious');
  await fault(page, false);
  await saved(page);
  await leave(page);
  await page.locator('.documents a').click();
  await expect(text(page)).toContainText('Precious');
});

test('restoring an earlier version keeps the newest text as a version', async ({ page }) => {
  await newPaper(page);
  await saved(page);
  await page.keyboard.type('Nine minutes of work');
  await saved(page);
  await openVersions(page);
  await page.getByRole('button', { name: 'Restore', exact: true }).first().click();
  await expect(text(page)).not.toContainText('Nine minutes');
  await saved(page);
  await page.reload();
  await openVersions(page);
  await page.getByRole('button', { name: 'Restore', exact: true }).first().click();
  await expect(text(page)).toContainText('Nine minutes of work');
});
