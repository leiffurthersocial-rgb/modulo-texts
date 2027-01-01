interface Run {
  done: number;
  total: number;
  note: string;
}

/** Writes each step down as it happens, so a run cut short by the browser closing the tab leaves a trace. */
export class RunLog {
  private run: Run = { done: 0, total: 0, note: '' };

  constructor(private readonly storage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>, private readonly key = 'modulo-check-run') {}

  start(total: number): void {
    this.save({ done: 0, total, note: 'starting' });
  }

  step(done: number, note: string): void {
    this.save({ ...this.run, done, note });
  }

  finish(): void {
    this.storage.removeItem(this.key);
  }

  interrupted(): Run | null {
    try {
      return JSON.parse(this.storage.getItem(this.key) ?? 'null') as Run | null;
    } catch {
      return null;
    }
  }

  private save(run: Run): void {
    this.run = run;
    this.storage.setItem(this.key, JSON.stringify(run));
  }
}
