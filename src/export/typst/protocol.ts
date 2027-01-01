import type { DocumentSettings } from '../../schema/settings';
import type { BrokenFormula, TypesetRequest } from './engine';

export interface CompileRequest extends TypesetRequest {
  font: DocumentSettings['font'];
}

export interface WorkerRequest extends CompileRequest {
  id: number;
}

export type WorkerResponse =
  | { id: number; ok: true; pdf: Uint8Array<ArrayBuffer>; broken: BrokenFormula[]; memoryBytes: number }
  | { id: number; ok: false; message: string };
