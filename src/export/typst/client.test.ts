import { describe, expect, test, vi } from 'vitest';
import { TypstClient, type WorkerLike } from './client';
import type { WorkerRequest, WorkerResponse } from './protocol';

const MB = 1024 * 1024;

/** Stands in for the WebAssembly worker, which only runs in a browser. */
class FakeWorker implements WorkerLike {
  onmessage: ((event: { data: WorkerResponse }) => void) | null = null;
  onerror: ((event: { message: string }) => void) | null = null;
  requests: WorkerRequest[] = [];
  terminated = false;
  postMessage(request: WorkerRequest) {
    this.requests.push(request);
  }
  terminate() {
    this.terminated = true;
  }
  finish(pdfText: string, memoryBytes = 50 * MB) {
    const id = this.requests.at(-1)!.id;
    this.onmessage?.({ data: { id, ok: true, pdf: new TextEncoder().encode(pdfText), memoryBytes } });
  }
  fail(message: string) {
    this.onmessage?.({ data: { id: this.requests.at(-1)!.id, ok: false, message } });
  }
}

function setup(options = {}) {
  const workers: FakeWorker[] = [];
  const client = new TypstClient(() => {
    const worker = new FakeWorker();
    workers.push(worker);
    return worker;
  }, options);
  return { client, workers };
}

const text = (bytes: Uint8Array) => new TextDecoder().decode(bytes);

describe('TypstClient', () => {
  test('returns the PDF the worker produces', async () => {
    const { client, workers } = setup();
    const pending = client.compile('= Hello');
    workers[0]!.finish('pdf of hello');
    const result = await pending;
    expect(result.status).toBe('ok');
    expect(result.status === 'ok' && text(result.pdf)).toBe('pdf of hello');
  });

  test('reports a document error and keeps the worker', async () => {
    const { client, workers } = setup();
    const pending = client.compile('#nope');
    workers[0]!.fail('unknown variable: nope');
    expect(await pending).toEqual({ status: 'error', message: 'unknown variable: nope' });
    void client.compile('ok');
    expect(workers).toHaveLength(1);
  });

  test('runs one compile at a time and skips all but the newest waiting one', async () => {
    const { client, workers } = setup();
    const first = client.compile('1');
    const second = client.compile('2');
    const third = client.compile('3');
    expect(await second).toEqual({ status: 'superseded' });
    expect(workers[0]!.requests.map((r) => r.source)).toEqual(['1']);
    workers[0]!.finish('pdf 1');
    expect((await first).status).toBe('ok');
    workers[0]!.finish('pdf 3');
    const result = await third;
    expect(result.status === 'ok' && text(result.pdf)).toBe('pdf 3');
    expect(workers[0]!.requests.map((r) => r.source)).toEqual(['1', '3']);
  });

  test('replaces the worker once it holds more memory than the limit', async () => {
    const { client, workers } = setup({ memoryLimitBytes: 200 * MB });
    const first = client.compile('1');
    workers[0]!.finish('a', 199 * MB);
    await first;
    expect(workers[0]!.terminated).toBe(false);
    const second = client.compile('2');
    workers[0]!.finish('b', 201 * MB);
    expect((await second).status).toBe('ok');
    expect(workers[0]!.terminated).toBe(true);
    void client.compile('3');
    expect(workers[1]!.requests.map((r) => r.source)).toEqual(['3']);
  });

  test('survives a worker crash', async () => {
    const { client, workers } = setup();
    const crashed = client.compile('1');
    workers[0]!.onerror?.({ message: 'out of memory' });
    expect(await crashed).toEqual({ status: 'error', message: 'out of memory' });
    const next = client.compile('2');
    workers[1]!.finish('recovered');
    expect((await next).status).toBe('ok');
  });

  test('gives up on a worker that never answers', async () => {
    vi.useFakeTimers();
    try {
      const { client, workers } = setup({ timeoutMs: 1000 });
      const hung = client.compile('1');
      vi.advanceTimersByTime(1000);
      expect(await hung).toEqual({ status: 'error', message: 'The PDF engine did not respond.' });
      expect(workers[0]!.terminated).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });

  test('dispose stops the worker and settles everything outstanding', async () => {
    const { client, workers } = setup();
    const running = client.compile('1');
    const waiting = client.compile('2');
    client.dispose();
    expect(await running).toEqual({ status: 'superseded' });
    expect(await waiting).toEqual({ status: 'superseded' });
    expect(workers[0]!.terminated).toBe(true);
  });
});
