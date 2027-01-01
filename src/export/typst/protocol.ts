import type { DocumentSettings } from '../../schema/settings';
import type { Typeset, TypesetRequest } from './engine';

export interface CompileRequest extends TypesetRequest {
  font: DocumentSettings['font'];
}

export interface WorkerRequest extends CompileRequest {
  id: number;
}

export type WorkerResponse =
  | ({ id: number; ok: true; memoryBytes: number } & Typeset)
  | { id: number; ok: false; message: string };
