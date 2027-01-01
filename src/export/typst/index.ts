import { TypstClient, type WorkerLike } from './client';

export { TypstClient, type CompileResult } from './client';

export function createTypstClient(): TypstClient {
  return new TypstClient(
    () => new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' }) as unknown as WorkerLike,
  );
}
