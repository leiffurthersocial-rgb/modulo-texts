/** Prepares HTML from other programs. The schema then drops everything a document can't hold. */
export function cleanPastedHtml(html: string): string {
  const { body } = new DOMParser().parseFromString(html, 'text/html');
  body.querySelectorAll('style, script, meta, link, title, noscript, template').forEach((element) => element.remove());

  for (const formula of body.querySelectorAll('.katex, .katex-display, mjx-container, .MathJax, math')) {
    const source = formula.querySelector('annotation[encoding="application/x-tex"]')?.textContent?.trim();
    if (!source || !formula.isConnected) continue;
    const display = formula.matches('.katex-display, [display="true"], [display="block"]') || formula.closest('.katex-display') !== null;
    const replacement = document.createElement(display ? 'div' : 'span');
    replacement.dataset.math = source;
    (formula.closest('.katex-display') ?? formula.closest('.katex') ?? formula).replaceWith(replacement);
  }

  // Tables live in a numbered figure with a caption. A table inside a cell can't be kept, but its text can.
  for (const inner of body.querySelectorAll('table table')) {
    const text = document.createElement('p');
    text.textContent = [...inner.querySelectorAll('td, th')].map((cell) => cell.textContent?.trim()).filter(Boolean).join(' ');
    inner.replaceWith(text);
  }
  for (const table of body.querySelectorAll('table')) {
    if (table.closest('figure[data-table]')) continue;
    const figure = document.createElement('figure');
    figure.dataset.table = '';
    const caption = document.createElement('figcaption');
    caption.append(...(table.caption?.childNodes ?? []));
    table.caption?.remove();
    table.replaceWith(figure);
    figure.append(caption, table);
  }
  return body.innerHTML;
}
