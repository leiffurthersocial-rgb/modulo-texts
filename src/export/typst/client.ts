import type { BrokenFormula } from './engine';
import type { CompileRequest, WorkerRequest, WorkerResponse } from './protocol';

export interface WorkerLike {
  onmessage: ((event: { data: WorkerResponse }) => void) | null;
  onerror: ((event: { message: string }) => void) | null;
  postMessage(request: WorkerRequest): void;
  terminate(): void;
}

export type CompileResult =
  | { status: 'ok'; pdf: Uint8Array<ArrayBuffer>; broken: BrokenFormula[]; memoryBytes: number; ms: number }
  | { status: 'error'; message: string }
  /** A newer request replaced this one before it ran. */
  | { status: 'superseded' };

interface Job {
  id: number;
  request: CompileRequest;
  startedAt: number;
  settle: (result: CompileResult) => void;
}

interface Options {
  memoryLimitBytes?: number;
  timeoutMs?: number;
}

/**
 * Runs the Typst compiler in a worker.
 *
 * The compiler never gives memory back (about 13 MB per compile of a 50-page document), and an iPad
 * closes tabs that use too much. So the worker is thrown away once it passes a limit, and a new one
 * starts with the next compile.
 */
export class TypstClient {
  private worker: WorkerLike | null = null;
  private workerFont: CompileRequest['font'] | null = null;
  private running: Job | null = null;
  private waiting: Job | null = null;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private nextId = 1;
  private readonly memoryLimitBytes: number;
  private readonly timeoutMs: number;

  constructor(
    private readonly createWorker: () => WorkerLike,
    { memoryLimitBytes = 220 * 1024 * 1024, timeoutMs = 60_000 }: Options = {},
  ) {
    this.memoryLimitBytes = memoryLimitBytes;
    this.timeoutMs = timeoutMs;
  }

  compile(request: CompileRequest): Promise<CompileResult> {
    return new Promise((settle) => {
      this.waiting?.settle({ status: 'superseded' });
      this.waiting = { id: this.nextId++, request, startedAt: 0, settle };
      this.runNext();
    });
  }

  dispose(): void {
    const outstanding = [this.running, this.waiting];
    this.running = this.waiting = null;
    this.stopWorker();
    for (const job of outstanding) job?.settle({ status: 'superseded' });
  }

  private runNext(): void {
    if (this.running || !this.waiting) return;
    const job = this.waiting;
    this.waiting = null;
    this.running = job;
    job.startedAt = performance.now();
    if (this.workerFont !== job.request.font) this.stopWorker();
    this.workerFont = job.request.font;
    this.worker ??= this.startWorker();
    this.timer = setTimeout(() => this.workerFailed('The PDF engine did not respond.'), this.timeoutMs);
    this.worker.postMessage({ ...job.request, id: job.id });
  }

  private startWorker(): WorkerLike {
    const worker = this.createWorker();
    worker.onmessage = ({ data }) => this.receive(data);
    worker.onerror = ({ message }) => this.workerFailed(message || 'The PDF engine stopped unexpectedly.');
    return worker;
  }

  private receive(response: WorkerResponse): void {
    const job = this.running;
    if (!job || response.id !== job.id) return;
    if (response.ok) {
      const { pdf, broken, memoryBytes } = response;
      if (memoryBytes > this.memoryLimitBytes) this.stopWorker();
      this.finish({ status: 'ok', pdf, broken, memoryBytes, ms: performance.now() - job.startedAt });
    } else {
      this.finish({ status: 'error', message: response.message });
    }
  }

  private workerFailed(message: string): void {
    this.stopWorker();
    this.finish({ status: 'error', message });
  }

  private finish(result: CompileResult): void {
    clearTimeout(this.timer);
    const job = this.running;
    this.running = null;
    job?.settle(result);
    this.runNext();
  }

  private stopWorker(): void {
    clearTimeout(this.timer);
    this.worker?.terminate();
    this.worker = null;
  }
}
