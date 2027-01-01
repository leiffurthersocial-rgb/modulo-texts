import { expect, test, type Page } from '@playwright/test';
import { newPaper, shortcut, text } from './helpers';

const emptyPaper = async (page: Page) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'New paper' }).click();
  await expect(text(page)).toBeFocused();
};

const paste = (page: Page, data: Record<string, string>) =>
  page.evaluate((given) => {
    const clipboard = new DataTransfer();
    for (const [type, value] of Object.entries(given)) clipboard.setData(type, value);
    const event = new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData: clipboard });
    // Firefox hands out an empty one.
    if (!event.clipboardData?.types.length) Object.defineProperty(event, 'clipboardData', { value: clipboard });
    document.querySelector('.ProseMirror')!.dispatchEvent(event);
  }, data);

test('LaTeX becomes headings and formulas, and undo gives the source back', async ({ page }) => {
  await newPaper(page);
  await page.keyboard.type('Before ');
  await paste(page, { 'text/plain': '\\section{Model}\\label{sec:m}\nThe \\emph{energy} is $E = mc^2$, see \\ref{sec:m}.\n\\begin{align}\na &= b \\\\\nc &= d\n\\end{align}' });
  await expect(text(page).locator('h1').last()).toHaveText('Model');
  await expect(text(page).locator('em')).toHaveText('energy');
  await expect(text(page).locator('.math-inline .katex')).toBeVisible();
  await expect(text(page).locator('.math-block .katex').first()).toBeVisible();
  await expect(text(page).locator('[data-ref]')).toHaveAttribute('data-text', '1');
  await expect(text(page)).toContainText('Before');
  await expect(page.getByText('Undo brings back what you pasted')).toBeVisible();
  await shortcut(page, 'Mod+z');
  await expect(text(page)).toContainText('\\section{Model}');
  await shortcut(page, 'Mod+z');
  await expect(text(page)).not.toContainText('section');
  await expect(text(page)).toContainText('Before');
});

test('a Markdown document pasted into an empty one brings its title', async ({ page }) => {
  await emptyPaper(page);
  await paste(page, { 'text/plain': '# On tea\n\nIt **cools**.\n\n## Method\n\n| a | b |\n|---|---|\n| 1 | 2 |' });
  await expect(text(page).locator('[data-front="title"]')).toHaveText('On tea');
  await expect(text(page).locator('strong')).toHaveText('cools');
  await expect(text(page).locator('figure table td')).toHaveCount(2);
});

test('rows with tabs become a table', async ({ page }) => {
  await newPaper(page);
  await paste(page, { 'text/plain': 'Time\tHeat\n1\t90\n2\t80\n' });
  await expect(text(page).locator('figure table tr')).toHaveCount(3);
  await expect(text(page).locator('figure table th')).toHaveCount(2);
});

test('a document from Word keeps its title and its footnotes', async ({ page }) => {
  await emptyPaper(page);
  await paste(page, {
    'text/plain': 'My title\nText[1]',
    'text/html': '<p class=MsoTitle>My title</p><h1>One</h1><p class=MsoNormal>Text<a href="#_ftn1" name="_ftnref1">[1]</a> here.</p><p class=MsoNormal><img src="file:///C:/a.png"></p><div style="mso-element:footnote-list"><div style="mso-element:footnote" id=ftn1><p class=MsoFootnoteText><a href="#_ftnref1">[1]</a> The note</p></div></div>',
  });
  await expect(text(page).locator('[data-front="title"]')).toHaveText('My title');
  await expect(text(page).locator('.footnote')).toHaveAttribute('aria-label', 'Footnote: The note');
  await expect(text(page).locator('figure')).toHaveCount(1);
  await expect(page.getByText('One picture could not come along')).toBeVisible();
});

test('plain text stays plain', async ({ page }) => {
  await newPaper(page);
  await paste(page, { 'text/plain': 'It costs $5 and $6.\nNext line' });
  await expect(text(page)).toContainText('It costs $5 and $6.');
  await expect(text(page).locator('.math-inline')).toHaveCount(0);
});
