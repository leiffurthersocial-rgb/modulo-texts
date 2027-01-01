/** Prepares HTML from other programs. The schema then drops everything a document can't hold. */
export function cleanPastedHtml(html: string): string {
  const { body } = new DOMParser().parseFromString(html, 'text/html');
  body.querySelectorAll('style, script, meta, link, title, noscript, template').forEach((element) => element.remove());

  wordLists(body);
  wordStyles(body);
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

/** Turns an element into another one with the same contents. */
function become(element: Element, tag: string, data: Record<string, string> = {}): HTMLElement {
  const made = document.createElement(tag);
  Object.assign(made.dataset, data);
  made.append(...element.childNodes);
  element.replaceWith(made);
  return made;
}

/** "Figure 1:" and "Tableau 2 –", which the document writes itself. */
const COUNTED = /^\s*(?:fig(?:ure|\.)?|table(?:au)?|tab\.|abb(?:ildung|\.)?|tabelle|illustration)\s*\d+(?:[.\-–]\d+)*\s*[:.–—-]?\s*/i;
function withoutNumber(caption: HTMLElement): HTMLElement {
  let extra = COUNTED.exec(caption.textContent ?? '')?.[0].length ?? 0;
  const texts = document.createTreeWalker(caption, NodeFilter.SHOW_TEXT);
  while (extra > 0 && texts.nextNode()) {
    const text = texts.currentNode as Text;
    const cut = Math.min(extra, text.length);
    text.deleteData(0, cut);
    extra -= cut;
  }
  return caption;
}

/** What Word and LibreOffice mark with their own classes: footnotes, title, quotes, captions, page breaks and the old contents. */
function wordStyles(body: HTMLElement): void {
  const notes = new Map<string, HTMLElement>();
  for (const note of body.querySelectorAll<HTMLElement>('div[id^="ftn"], div[id^="edn"], div[id^="sdfootnote"], div[id^="sdendnote"]')) {
    note.querySelectorAll('a[href^="#_ftnref"], a[href^="#_ednref"], a[href^="#sdfootnote"], a[href^="#sdendnote"]').forEach((back) => back.remove());
    const text = document.createElement('span');
    text.dataset.footnote = '';
    const lines = note.querySelectorAll('p');
    lines.forEach((line, i) => text.append(...(i ? [document.createElement('br')] : []), ...line.childNodes));
    if (!lines.length) text.append(...note.childNodes);
    // The space that stood behind the number.
    const first = document.createTreeWalker(text, NodeFilter.SHOW_TEXT).nextNode();
    if (first) first.textContent = first.textContent!.replace(/^[\s\u00a0]+/, '');
    notes.set(note.id, text);
    note.remove();
  }
  for (const mark of body.querySelectorAll<HTMLAnchorElement>('a[href^="#_ftn"], a[href^="#_edn"], a[href^="#sdfootnote"], a[href^="#sdendnote"]')) {
    const note = notes.get(mark.getAttribute('href')!.replace(/^#_?/, '').replace(/sym$/, ''));
    if (!note) continue;
    const outer = mark.closest('sup') ?? mark;
    outer.replaceWith(note.cloneNode(true));
  }
  body.querySelectorAll('[style*="footnote-list"], [style*="endnote-list"]').forEach((list) => list.remove());

  const styled = (name: string) => [...body.querySelectorAll<HTMLElement>(`p[class^="${name}"]`)].filter((line) => line.textContent?.trim());
  styled('MsoTitle').slice(0, 1).forEach((line) => become(line, 'h1', { front: 'title' }));
  styled('MsoSubtitle').slice(0, 1).forEach((line) => become(line, 'p', { front: 'subtitle' }));
  for (const line of [...styled('MsoQuote'), ...styled('MsoIntenseQuote')]) {
    const before = line.previousElementSibling;
    if (before?.tagName === 'BLOCKQUOTE') before.append(line);
    else {
      const quote = document.createElement('blockquote');
      line.replaceWith(quote);
      quote.append(line);
    }
  }
  // The contents make themselves here.
  const contents = [...body.querySelectorAll<HTMLElement>('p[class^="MsoToc"]')];
  contents[0]?.before(Object.assign(document.createElement('nav'), { className: 'toc' }));
  body.querySelectorAll<HTMLElement>('nav.toc').forEach((nav) => (nav.dataset.toc = ''));
  contents.forEach((line) => line.remove());

  for (const line of body.querySelectorAll('br[style*="page-break-before"]')) {
    const holder = line.closest('p') ?? line;
    if (holder.textContent?.trim()) holder.before(document.createElement('hr'));
    else holder.replaceWith(document.createElement('hr'));
  }

  // Pictures from Word are files on that computer, which a web page can't read. A frame with the caption stays in their place.
  for (const picture of body.querySelectorAll('img[src^="file:"], img[src^="blob:"], img:not([src])')) {
    const holder = picture.closest('p');
    if (!holder || holder.textContent?.trim()) {
      picture.remove();
      continue;
    }
    const figure = document.createElement('figure');
    figure.dataset.asset = '';
    figure.dataset.alt = picture.getAttribute('alt') ?? '';
    const caption = document.createElement('figcaption');
    const below = holder.nextElementSibling;
    if (below?.matches('p[class^="MsoCaption"]')) {
      caption.append(...withoutNumber(below as HTMLElement).childNodes);
      below.remove();
    }
    figure.append(caption);
    holder.replaceWith(figure);
  }
  for (const table of body.querySelectorAll('table')) {
    const outer = table.parentElement?.tagName === 'DIV' && table.parentElement.childElementCount === 1 ? table.parentElement : table;
    const line = [outer.previousElementSibling, outer.nextElementSibling].find((near) => near?.matches('p[class^="MsoCaption"]'));
    if (!line || table.caption) continue;
    table.createCaption().append(...withoutNumber(line as HTMLElement).childNodes);
    line.remove();
  }
}

/** How many pictures in pasted HTML can't come along. */
export const lostPictures = (html: string): number => html.match(/<img\b[^>]*\bsrc=["']?(?:file|https?):/gi)?.length ?? 0;

/** Whether HTML holds nothing but coloured lines, as code editors copy them. The plain text says more. */
export const isOnlyLines = (html: string): boolean => !/<(?:h[1-6]|li|table|strong|b|em|i|a|img|sup|sub|math|blockquote|pre)\b/i.test(html) && !/data-pm-slice/.test(html);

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
