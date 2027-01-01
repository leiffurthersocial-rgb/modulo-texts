import { useState, type ChangeEvent } from 'react';
import { downloadFile, shareFile } from '../export/deliver';
import { packModulo, unpackModulo } from '../storage/moduloFile';
import type { Report } from './CheckPage';

const sample = () =>
  new File([packModulo({ document: { greeting: 'Grüße, ∫x²' }, assets: {} })], 'sample.modulo', {
    type: 'application/octet-stream',
  });

export function FileCheck({ report }: { report: Report }) {
  const [result, setResult] = useState('');

  function show(name: string, text: string) {
    setResult(text);
    report(name, text);
  }

  async function open(event: ChangeEvent<HTMLInputElement>, name: string) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    try {
      const { document } = unpackModulo(new Uint8Array(await file.arrayBuffer()));
      show(name, `Passed. Opened ${file.name}: ${JSON.stringify(document)}`);
    } catch (error) {
      show(name, `${file.name}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  async function share() {
    const outcome = await shareFile(sample());
    show('Save .modulo by sharing', outcome.status === 'failed' ? `failed (${outcome.reason})` : outcome.status);
  }

  return (
    <section>
      <h2>4. Save and open a file</h2>
      <p>
        Save the sample to Files. Then open it with the first button. If the file is greyed out there, use the second one.
      </p>
      <div className="row">
        <button onClick={() => void share()}>Share sample</button>
        <button onClick={() => downloadFile(sample())}>Download sample</button>
      </div>
      <div className="row">
        <label className="file-button">
          Open .modulo file
          <input type="file" accept=".modulo" data-testid="open-modulo" onChange={(e) => void open(e, 'Open, .modulo only')} />
        </label>
        <label className="file-button">
          Open any file
          <input type="file" data-testid="open-any" onChange={(e) => void open(e, 'Open, any file')} />
        </label>
      </div>
      <p className="result" data-testid="file-result" role="status">{result}</p>
    </section>
  );
}
