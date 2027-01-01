import katex, { type KatexOptions } from 'katex';

/** Commands from common LaTeX packages that KaTeX doesn't know, for formulas pasted from papers. */
const MACROS: Record<string, string> = {
  '\\mbox': '\\text{#1}', '\\textsc': '\\text{#1}', '\\label': '\\@secondoftwo{#1}{}', '\\mathbbm': '\\mathbb{#1}', '\\idotsint': '\\int\\!\\cdots\\!\\int',
  '\\upmu': '\\text{μ}', '\\euro': '\\text{€}', '\\arccot': '\\operatorname{arccot}', '\\argmin': '\\operatorname*{arg\\,min}', '\\argmax': '\\operatorname*{arg\\,max}',
};

/** How formulas are read, everywhere. A new object each time, as \gdef writes into it. */
export const readingOptions = (display: boolean): KatexOptions => ({
  displayMode: display, throwOnError: true, strict: false, maxExpand: 200, macros: { ...MACROS },
});

export { katex };
