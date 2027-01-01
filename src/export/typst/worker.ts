import { createTypstCompiler, loadFonts } from '@myriaddreamin/typst.ts';
import * as wasmModule from '@myriaddreamin/typst-ts-web-compiler';
import wasmUrl from '@myriaddreamin/typst-ts-web-compiler/wasm?url';
import type { WorkerRequest, WorkerResponse } from './protocol';

const PDF_FORMAT = 1;
const MAIN = '/main.typ';
const FONTS = [
  'LibertinusSerif-Regular.otf',
  'LibertinusSerif-Bold.otf',
  'LibertinusSerif-Italic.otf',
  'LibertinusSerif-BoldItalic.otf',
  'NewCMMath-Regular.otf',
  'DejaVuSansMono.ttf',
];

async function download(url: string): Promise<Uint8Array> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Could not load ${url} (${response.status})`);
  return new Uint8Array(await response.arrayBuffer());
}

async function start() {
  const [wasm, ...fonts] = await Promise.all([wasmUrl, ...FONTS.map((f) => `/fonts/${f}`)].map(download));
  // Starting the module here, rather than through the driver, is what gives access to its memory size.
  const { memory } = await wasmModule.default({ module_or_path: wasm! });
  const compiler = createTypstCompiler();
  await compiler.init({
    getWrapper: async () => wasmModule,
    beforeBuild: [loadFonts(fonts, { assets: false })],
  });
  return { compiler, memory };
}

const ready = start();
ready.catch(() => {}); // reported by the first request instead

async function compile({ id, source }: WorkerRequest): Promise<WorkerResponse> {
  try {
    const { compiler, memory } = await ready;
    compiler.addSource(MAIN, source);
    const { result, diagnostics } = await compiler.compile({
      mainFilePath: MAIN,
      format: PDF_FORMAT,
      diagnostics: 'full',
    });
    if (!result) {
      const message = diagnostics?.map((d) => d.message).join('\n') || 'The document could not be typeset.';
      return { id, ok: false, message };
    }
    return { id, ok: true, pdf: new Uint8Array(result), memoryBytes: memory.buffer.byteLength };
  } catch (error) {
    return { id, ok: false, message: error instanceof Error ? error.message : String(error) };
  }
}

self.onmessage = async ({ data }: MessageEvent<WorkerRequest>) => {
  const response = await compile(data);
  self.postMessage(response, { transfer: response.ok ? [response.pdf.buffer] : [] });
};
