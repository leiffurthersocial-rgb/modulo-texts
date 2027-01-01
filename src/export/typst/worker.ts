import wasmUrl from '@myriaddreamin/typst-ts-web-compiler/wasm?url';
import { createEngine, type Engine } from './engine';
import { FONT_FILES } from './fonts';
import mitexUrl from './mitex/mitex.wasm?url';
import type { WorkerRequest, WorkerResponse } from './protocol';

async function download(url: string): Promise<Uint8Array> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Could not load ${url} (${response.status})`);
  return new Uint8Array(await response.arrayBuffer());
}

/** One worker serves one document font. The client starts another one when the font changes. */
let engine: Promise<Engine> | undefined;
async function start(font: WorkerRequest['font']): Promise<Engine> {
  const urls = [wasmUrl, mitexUrl, ...FONT_FILES[font].map((name) => `/fonts/${name}`)];
  const [wasm, mitex, ...fonts] = await Promise.all(urls.map(download));
  return createEngine({ wasm: wasm!, mitex: mitex!, fonts });
}

async function respond({ id, font, ...request }: WorkerRequest): Promise<WorkerResponse> {
  try {
    const ready = await (engine ??= start(font));
    const { pdf, broken } = await ready.typeset(request);
    return { id, ok: true, pdf, broken, memoryBytes: ready.memoryBytes() };
  } catch (error) {
    return { id, ok: false, message: error instanceof Error ? error.message : String(error) };
  }
}

self.onmessage = async ({ data }: MessageEvent<WorkerRequest>) => {
  const response = await respond(data);
  self.postMessage(response, { transfer: response.ok ? [response.pdf.buffer] : [] });
};
