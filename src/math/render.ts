import katex from 'katex';

export interface RenderedMath {
  html: string;
  error: string | null;
}

const cache = new Map<string, RenderedMath>();

/** LaTeX to HTML. Never throws: an unreadable formula comes back with an error and its source. */
export function renderMath(latex: string, display: boolean): RenderedMath {
  const key = (display ? 'd' : 'i') + latex;
  let result = cache.get(key);
  if (!result) {
    try {
      result = { html: katex.renderToString(latex, { displayMode: display, throwOnError: true, strict: false, maxExpand: 200 }), error: null };
    } catch (error) {
      const message = (error instanceof Error ? error.message : String(error)).replace('Undefined control sequence:', 'Unknown command:');
      result = { html: '', error: message.replace(/^KaTeX parse error:\s*/, '').replace(/[\u0332]/g, '').replace(/ at position \d+:.*$/s, '').replace(/ at end of input:.*$/s, '. Something is missing at the end') };
    }
    if (cache.size > 2000) cache.clear();
    cache.set(key, result);
  }
  return result;
}
