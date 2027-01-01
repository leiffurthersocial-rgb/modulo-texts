/** Prepares HTML from other programs. The schema then drops everything a document can't hold. */
export function cleanPastedHtml(html: string): string {
  const { body } = new DOMParser().parseFromString(html, 'text/html');
  body.querySelectorAll('style, script, meta, link, title, noscript, template').forEach((element) => element.remove());

  wordLists(body);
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

/** Word writes lists as ordinary paragraphs with a typed bullet or number. */
function wordLists(body: HTMLElement): void {
  const ignored = [...body.querySelectorAll<HTMLElement>('span[style*="mso-list"]')].filter((span) => /mso-list:\s*ignore/i.test(span.getAttribute('style')!));
  const signs = new Map<Element, string>();
  for (const span of ignored) {
    const line = span.closest('p, h1, h2, h3, h4, h5, h6, li');
    if (line) signs.set(line, (span.textContent ?? '').trim());
    span.remove();
  }
  // The lists that are open at this point, outermost first.
  let open: HTMLElement[] = [];
  let last: Element | null = null;
  for (const line of body.querySelectorAll<HTMLElement>('p')) {
    const level = Number(/mso-list:\s*\S+\s+level(\d)/i.exec(line.getAttribute('style') ?? '')?.[1] ?? 0);
    const sign = signs.get(line);
    if (!level || sign === undefined) continue;
    const number = /^\(?(\d+|[a-z]{1,4})[.)]/i.exec(sign);
    if (last === null || line.previousElementSibling !== last) open = [];
    open.length = Math.min(open.length, level);
    const tag = number ? 'OL' : 'UL';
    if (open.at(-1)?.tagName !== tag && open.length === level) open.pop();
    if (open.length < level) {
      const list = document.createElement(tag);
      if (number && Number(number[1]) > 1) list.setAttribute('start', number[1]!);
      const item = open.at(-1)?.lastElementChild;
      if (item) item.append(list);
      else line.before(list);
      open.push(list);
    }
    const item = document.createElement('li');
    open.at(-1)!.append(item);
    last = open[0]!;
    item.append(line);
  }
}
