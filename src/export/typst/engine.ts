import { createTypstCompiler, loadFonts } from '@myriaddreamin/typst.ts';
import * as wasmModule from '@myriaddreamin/typst-ts-web-compiler';
import { coveredCharacters, missingCharacters } from './coverage';
import template from './template.typ?raw';

/** A formula in Typst's own notation, with the LaTeX it was made from. */
export interface FormulaSource {
  latex: string;
  source: string;
  display: boolean;
}

export interface TypesetRequest {
  source: string;
  /** The document refers to them by position. */
  formulas: FormulaSource[];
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
  /** How many pictures can't be read. */
  badImages: number;
  /** Characters that none of the fonts has. */
  missing: string[];
  /** How many equations and tables had to be made much smaller to fit on the page. */
  small: { equation: number; table: number };
}

export interface Engine {
  typeset(request: TypesetRequest): Promise<Typeset>;
  memoryBytes(): number;
}

const PDF_FORMAT = 1;
const MAIN = '/main.typ';
const PROBE = '/probe.typ';

/** Starts the Typst compiler. Works in a browser worker and in Node. */
export async function createEngine(parts: { wasm: Uint8Array; fonts: Uint8Array[] }): Promise<Engine> {
  // Starting the module here, rather than through the driver, is what gives access to its memory size.
  const { memory } = await wasmModule.default({ module_or_path: parts.wasm as Uint8Array<ArrayBuffer> });
  const compiler = createTypstCompiler();
  await compiler.init({ getWrapper: async () => wasmModule, beforeBuild: [loadFonts(parts.fonts, { assets: false })] });
  compiler.addSource('/template.typ', template);
  const covered = coveredCharacters(parts.fonts);

  const encoder = new TextEncoder();
  const put = (path: string, text: string) => compiler.mapShadow(path, encoder.encode(text));
  let mapped: string[] = [];

  async function compile(mainFilePath: string): Promise<Pick<Typeset, 'pdf' | 'small'> | { pdf?: undefined; message: string }> {
    const made = await compiler.runWithWorld({ mainFilePath }, async (world) => {
      try {
        await world.compile({ diagnostics: 'none' });
        const { result } = world.pdf({ diagnostics: 'none' }) as unknown as { result?: Uint8Array };
        if (!result) return null;
        const marked = await world.query<string[]>({ selector: '<small>', field: 'value' });
        const count = (kind: string) => marked.filter((value) => value === kind).length;
        return { pdf: new Uint8Array(result), small: { equation: count('equation'), table: count('table') } };
      } catch {
        return null;
      }
    });
    if (made) return made;
    // Only this way of compiling says in words what is wrong.
    const { diagnostics } = await compiler.compile({ mainFilePath, format: PDF_FORMAT, diagnostics: 'full' });
    return { message: diagnostics?.map((d) => d.message).join('\n') || 'The document could not be typeset.' };
  }

  /** Finds the formulas or pictures that stop the document from compiling, by halving the list again and again. */
  async function findBroken(indices: number[], probe: (i: number) => string): Promise<Map<number, string>> {
    if (indices.length === 0) return new Map();
    compiler.addSource(PROBE, `#import "/template.typ": *\n${indices.map(probe).join('\n\n')}`);
    const result = await compile(PROBE);
    if (result.pdf) return new Map();
    if (indices.length === 1) return new Map([[indices[0]!, result.message]]);
    const middle = indices.length >> 1;
    return new Map([...(await findBroken(indices.slice(0, middle), probe)), ...(await findBroken(indices.slice(middle), probe))]);
  }

  return {
    memoryBytes: () => memory.buffer.byteLength,
    async typeset({ source, formulas, layout, files }) {
      for (const path of mapped) compiler.unmapShadow(path);
      mapped = files.map(({ path }) => path);
      for (const { path, bytes } of files) compiler.mapShadow(path, bytes);
      put('/layout.json', layout);
      put('/formulas.json', JSON.stringify(formulas));
      put('/broken.json', '[]');
      put('/bad-images.json', '[]');
      const missing = missingCharacters([source, ...formulas.map((f) => f.source.replace(/\\u\{([\da-f]+)\}/g, (_all, code: string) => String.fromCodePoint(parseInt(code, 16))))], covered);
      compiler.addSource(MAIN, source);

      const first = await compile(MAIN);
      if (first.pdf) return { pdf: first.pdf, broken: [], badImages: 0, missing, small: first.small };
      const broken = await findBroken(formulas.map((_, i) => i), (i) => (formulas[i]!.display ? `#display-math(${i}, none)` : `#inline-math(${i})`));
      const badImages = await findBroken(files.map((_, i) => i), (i) => `#image(${JSON.stringify(files[i]!.path)})`);
      if (broken.size + badImages.size === 0) throw new Error(first.message);
      put('/broken.json', JSON.stringify([...broken.keys()]));
      put('/bad-images.json', JSON.stringify([...badImages.keys()].map((i) => files[i]!.path)));
      const second = await compile(MAIN);
      if (!second.pdf) throw new Error(second.message);
      return { pdf: second.pdf, broken: [...broken].map(([i, message]) => ({ latex: formulas[i]!.latex, message })), badImages: badImages.size, missing, small: second.small };
    },
  };
}
