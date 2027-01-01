import { createTypstCompiler, loadFonts } from '@myriaddreamin/typst.ts';
import * as wasmModule from '@myriaddreamin/typst-ts-web-compiler';
import mitexSpecs from './mitex/specs/mod.typ?raw';
import mitexPrelude from './mitex/specs/prelude.typ?raw';
import mitexLatex from './mitex/specs/latex/standard.typ?raw';
import template from './template.typ?raw';

export interface TypesetRequest {
  source: string;
  /** LaTeX sources. The document refers to them by position. */
  formulas: string[];
  /** Sizes and distances for the template, as JSON. */
  layout: string;
  files: { path: string; bytes: Uint8Array }[];
}

export interface BrokenFormula {
  latex: string;
  message: string;
}

export interface Typeset {
  pdf: Uint8Array<ArrayBuffer>;
  broken: BrokenFormula[];
}

export interface Engine {
  typeset(request: TypesetRequest): Promise<Typeset>;
  memoryBytes(): number;
}

const PDF_FORMAT = 1;
const MAIN = '/main.typ';
const PROBE = '/probe.typ';

/** Starts the Typst compiler. Works in a browser worker and in Node. */
export async function createEngine(parts: { wasm: Uint8Array; mitex: Uint8Array; fonts: Uint8Array[] }): Promise<Engine> {
  // Starting the module here, rather than through the driver, is what gives access to its memory size.
  const { memory } = await wasmModule.default({ module_or_path: parts.wasm as Uint8Array<ArrayBuffer> });
  const compiler = createTypstCompiler();
  await compiler.init({ getWrapper: async () => wasmModule, beforeBuild: [loadFonts(parts.fonts, { assets: false })] });
  compiler.addSource('/template.typ', template);
  compiler.addSource('/mitex/specs/mod.typ', mitexSpecs);
  compiler.addSource('/mitex/specs/prelude.typ', mitexPrelude);
  compiler.addSource('/mitex/specs/latex/standard.typ', mitexLatex);
  compiler.mapShadow('/mitex/mitex.wasm', parts.mitex);

  const encoder = new TextEncoder();
  const put = (path: string, text: string) => compiler.mapShadow(path, encoder.encode(text));
  let mapped: string[] = [];

  async function compile(mainFilePath: string) {
    const { result, diagnostics } = await compiler.compile({ mainFilePath, format: PDF_FORMAT, diagnostics: 'full' });
    const message = diagnostics?.map((d) => d.message).join('\n') || 'The document could not be typeset.';
    return result ? { pdf: new Uint8Array(result) } : { message };
  }

  /** Finds the formulas that stop the document from compiling, by halving the list again and again. */
  async function findBroken(indices: number[]): Promise<Map<number, string>> {
    compiler.addSource(PROBE, `#import "/template.typ": *\n${indices.map((i) => `#inline-math(${i})`).join('\n')}`);
    const result = await compile(PROBE);
    if (result.pdf) return new Map();
    if (indices.length === 1) return new Map([[indices[0]!, result.message]]);
    const middle = indices.length >> 1;
    return new Map([...(await findBroken(indices.slice(0, middle))), ...(await findBroken(indices.slice(middle)))]);
  }

  return {
    memoryBytes: () => memory.buffer.byteLength,
    async typeset({ source, formulas, layout, files }) {
      for (const path of mapped) compiler.unmapShadow(path);
      mapped = files.map(({ path }) => path);
      for (const { path, bytes } of files) compiler.mapShadow(path, bytes);
      put('/layout.json', layout);
      put('/formulas.json', JSON.stringify(formulas));
      put('/broken.json', '{}');
      compiler.addSource(MAIN, source);

      const first = await compile(MAIN);
      if (first.pdf) return { pdf: first.pdf, broken: [] };
      const broken = formulas.length ? await findBroken(formulas.map((_, i) => i)) : new Map<number, string>();
      if (broken.size === 0) throw new Error(first.message);
      put('/broken.json', JSON.stringify(Object.fromEntries(broken)));
      const second = await compile(MAIN);
      if (!second.pdf) throw new Error(second.message);
      return { pdf: second.pdf, broken: [...broken].map(([i, message]) => ({ latex: formulas[i]!, message })) };
    },
  };
}
