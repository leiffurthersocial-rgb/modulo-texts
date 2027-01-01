import { useRef, useState } from 'react';
import { downloadFile, shareFile } from '../export/deliver';
import { createTypstClient } from '../export/typst';
import type { Report } from './CheckPage';
import { drawPage } from './drawPage';
import { RunLog } from './runLog';
import { stressDocument } from './stressDocument';

const RUNS = Number(new URLSearchParams(location.search).get('runs')) || 20;
const SHOWN_PAGE = 4;
const megabytes = (bytes: number) => Math.round(bytes / 1024 / 1024);
const log = new RunLog(localStorage);
const interrupted = log.interrupted();

export function PdfCheck({ report }: { report: Report }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [running, setRunning] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [shareResult, setShareResult] = useState('');
  const [result, setResult] = useState(
    interrupted
      ? `Failed last time: the browser closed the page after ${interrupted.done} of ${interrupted.total} (${interrupted.note}).`
      : '',
  );

  function show(text: string) {
    setResult(text);
    report('PDF', text);
  }

  async function run() {
    setRunning(true);
    setFile(null);
    const typst = createTypstClient();
    const times: number[] = [];
    let peak = 0;
    let pdf: Uint8Array<ArrayBuffer> | undefined;
    log.start(RUNS);
    try {
      for (let i = 1; i <= RUNS; i++) {
        setResult(`Typesetting ${i} of ${RUNS}…`);
        const outcome = await typst.compile({ source: stressDocument(i), font: 'libertinus', formulas: [], layout: '{}', files: [] });
        if (outcome.status !== 'ok') throw new Error(outcome.status === 'error' ? outcome.message : 'interrupted');
        times.push(Math.round(outcome.ms));
        peak = Math.max(peak, megabytes(outcome.memoryBytes));
        pdf = outcome.pdf;
        log.step(i, `${megabytes(outcome.memoryBytes)} MB`);
      }
      typst.dispose();
      const pages = await drawPage(pdf!, SHOWN_PAGE, canvas.current!);
      setFile(new File([pdf!], 'modulo-check.pdf', { type: 'application/pdf' }));
      const later = times.slice(1).sort((a, b) => a - b);
      const typical = later[Math.floor(later.length / 2)] ?? times[0];
      show(`Passed. ${pages} pages, ${RUNS} runs. First ${times[0]} ms, typical ${typical} ms, slowest ${Math.max(...times)} ms, peak ${peak} MB.`);
    } catch (error) {
      show(`Failed: ${error instanceof Error ? error.message : String(error)}`);
    } finally {
      typst.dispose();
      log.finish();
      setRunning(false);
    }
  }

  async function share() {
    const outcome = await shareFile(file!);
    const text = outcome.status === 'failed' ? `failed (${outcome.reason})` : outcome.status;
    setShareResult(text);
    report('Share PDF', text);
  }

  return (
    <section>
      <h2>2. A long PDF, many times</h2>
      <p>
        Typesets a 50-page paper {RUNS} times and shows one page of it. The first run downloads about 10 MB. Then try both
        buttons, and check that the PDF opens in Files.
      </p>
      <div className="row">
        <button className="primary" disabled={running} onClick={() => void run()}>Run PDF test</button>
        <button disabled={!file} onClick={() => void share()}>Share PDF</button>
        <button disabled={!file} onClick={() => downloadFile(file!)}>Download PDF</button>
      </div>
      <p className="result" data-testid="pdf-result" role="status">{result}</p>
      {shareResult && <p className="result">Share: {shareResult}</p>}
      <canvas ref={canvas} data-testid="pdf-page" hidden={!file} role="img" aria-label={`Page ${SHOWN_PAGE} of the PDF`} />
    </section>
  );
}
