import { engineFile } from './download';
import { createEngine, type Engine } from './engine';
import { FONT_FILES } from './fonts';
import { WASM_URLS, fontUrl } from './urls';
import type { WorkerRequest, WorkerResponse } from './protocol';

/** One worker serves one document font. The client starts another one when the font changes. */
let engine: Promise<Engine> | undefined;
async function start(font: WorkerRequest['font']): Promise<Engine> {
  const urls = [...WASM_URLS, ...FONT_FILES[font].map(fontUrl)];
  const [wasm, mitex, ...fonts] = await Promise.all(urls.map(engineFile));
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
