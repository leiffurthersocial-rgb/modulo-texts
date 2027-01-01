export interface WorkerRequest {
  id: number;
  source: string;
}

export type WorkerResponse =
  | { id: number; ok: true; pdf: Uint8Array<ArrayBuffer>; memoryBytes: number }
  | { id: number; ok: false; message: string };
