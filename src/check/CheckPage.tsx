import { useEffect, useState } from 'react';
import { AutoCheck } from './AutoCheck';
import { EditorCheck } from './EditorCheck';
import { FileCheck } from './FileCheck';
import { PdfCheck } from './PdfCheck';
import { ShortcutCheck } from './ShortcutCheck';
import { describeDevice } from './device';

export type Report = (name: string, value: string) => void;

export function CheckPage() {
  const [results, setResults] = useState<Record<string, string>>({});
  const [copied, setCopied] = useState(false);

  const report: Report = (name, value) => {
    setCopied(false);
    setResults((before) => (before[name] === value ? before : { ...before, [name]: value }));
  };

  useEffect(() => {
    void describeDevice().then((device) => report('Device', device));
  }, []);

  const text = Object.entries(results).map(([name, value]) => `${name}: ${value}`).join('\n');

  return (
    <main className="page">
      <h1>iPad check</h1>
      <p>
        What only a real iPad can answer. The first check runs by itself, the others need your hands. Do them in Safari, then
        add this page to your Home Screen and do them again there. Send me the report at the end.
      </p>

      <AutoCheck report={report} />
      <PdfCheck report={report} />
      <ShortcutCheck report={report} />
      <EditorCheck report={report} />
      <FileCheck report={report} />

      <section>
        <h2>Report</h2>
        <p>Copy this and paste it into our chat.</p>
        <textarea aria-label="Report" readOnly rows={9} value={text} />
        <button
          className="primary"
          onClick={() => void navigator.clipboard.writeText(text).then(() => setCopied(true), () => setCopied(false))}
        >
          {copied ? 'Copied' : 'Copy report'}
        </button>
      </section>
    </main>
  );
}
