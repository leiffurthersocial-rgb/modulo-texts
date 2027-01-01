import { useRef, useState } from 'react';
import type { Report } from './CheckPage';
import { automaticChecks, type Result } from './automatic';
import { RunLog } from './runLog';

const log = new RunLog(localStorage, 'modulo-check-automatic');
const interrupted = log.interrupted();
const MARKS = { passed: '✓', note: '–', failed: '✕' } as const;
const WORDS = { passed: 'Passed', note: 'Note', failed: 'Failed' } as const;

export function AutoCheck({ report }: { report: Report }) {
  const stage = useRef<HTMLDivElement>(null);
  const page = useRef<HTMLDivElement>(null);
  const [now, setNow] = useState<string | null>(null);
  const [results, setResults] = useState<[string, Result][]>([]);

  async function run() {
    const checks = automaticChecks(page.current!);
    const done: [string, Result][] = [];
    setResults([]);
    log.start(checks.length);
    for (const [i, check] of checks.entries()) {
      setNow(check.name);
      log.step(i, check.name);
      let result: Result;
      try {
        const answer = await check.run(stage.current!);
        result = typeof answer === 'string' ? { status: 'passed', text: answer } : answer;
      } catch (error) {
        result = { status: 'failed', text: error instanceof Error ? error.message : String(error) };
      }
      done.push([check.name, result]);
      setResults([...done]);
      report(check.name, `${WORDS[result.status]}. ${result.text}`);
    }
    log.finish();
    setNow(null);
  }

  const failed = results.filter(([, { status }]) => status === 'failed').length;
  return (
    <section>
      <h2>1. Automatic checks</h2>
      <p>One tap tries storage, pictures, files, the editor, its speed and PDFs in every format. It takes about half a minute and changes none of your documents.</p>
      <div className="row"><button className="primary" disabled={now !== null} onClick={() => void run()}>Run all checks</button></div>
      <p className="result" role="status" data-testid="automatic-result">
        {now ? `${now}…` : results.length ? (failed ? `${failed} failed.` : 'All done, nothing failed.') : interrupted ? `The browser closed the page last time, during “${interrupted.note}”.` : ''}
      </p>
      <ul className="checks">
        {results.map(([name, { status, text }]) => (
          <li key={name} data-status={status}><span aria-label={WORDS[status]}>{MARKS[status]}</span><div><b>{name}</b> {text}</div></li>
        ))}
      </ul>
      <div ref={stage} className="stage" aria-hidden inert />
      <div ref={page} className="stage-page" aria-hidden />
    </section>
  );
}
