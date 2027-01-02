import { expect, test } from '@playwright/test';

test.use({ locale: 'de-CH' });

test('the app speaks the language of the device, and another one when asked', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('html')).toHaveAttribute('lang', 'de');
  await page.getByRole('button', { name: 'Neuer Artikel' }).click();
  const sheet = page.locator('.ProseMirror');
  await expect(sheet.locator('h1, .title, [data-placeholder]').first()).toBeVisible();
  await page.keyboard.type('Grüße');
  await page.keyboard.press('Enter');

  // An action is found by its German and by its English name.
  await page.keyboard.press('ControlOrMeta+k');
  await page.getByPlaceholder('Was möchtest du tun?').fill('abbildung');
  await expect(page.getByRole('option', { name: /^Abbildung/ }).first()).toBeVisible();
  await page.getByPlaceholder('Was möchtest du tun?').fill('settings');
  await page.keyboard.press('Enter');

  // A new document is written in the language of the device.
  await page.getByRole('tab', { name: 'Schreiben' }).click();
  await expect(page.getByRole('combobox')).toHaveValue('de-DE');
  await page.getByRole('radio', { name: 'Français' }).click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'fr');
  await expect(page.getByRole('tab', { name: 'Écriture' })).toBeVisible();
  await expect(page.getByRole('combobox')).toHaveValue('de-DE');
  await page.getByRole('tab', { name: 'Guides' }).click();
  await expect(page.getByText('Comment tout fonctionne')).toBeVisible();

  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('lang', 'fr');
  await expect(sheet).toContainText('Grüße');
  await expect(page.getByRole('button', { name: 'Tous les documents' })).toBeVisible();
});

test('hints on the page change with the language', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Neuer Artikel' }).click();
  const hints = () => page.locator('.ProseMirror [data-placeholder]').evaluateAll((all) => all.map((each) => (each as HTMLElement).dataset.placeholder));
  await expect.poll(hints).toContain('Titel');
  await page.keyboard.press('ControlOrMeta+k');
  await page.getByPlaceholder('Was möchtest du tun?').fill('einstellungen');
  await page.keyboard.press('Enter');
  await page.getByRole('tab', { name: 'Schreiben' }).click();
  await page.getByRole('radio', { name: 'English' }).click();
  await expect.poll(hints).toContain('Title');
});
