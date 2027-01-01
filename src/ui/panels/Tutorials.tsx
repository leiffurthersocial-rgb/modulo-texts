import type { ReactNode } from 'react';
import { appLanguage } from '../../i18n';
import { Rich } from '../Rich';
import { TUTORIALS } from '../tutorials';

/** One paragraph, list or group of pairs. */
function Part({ text }: { text: string }): ReactNode {
  const lines = text.split('\n');
  const items = (sign: string) => lines.map((line, i) => <li key={i}><Rich text={line.slice(sign.length)} /></li>);
  if (text.startsWith('- ')) return <ul>{items('- ')}</ul>;
  if (text.startsWith('1. ')) return <ol>{items('1. ')}</ol>;
  if (!text.startsWith(': ')) return <p><Rich text={text} /></p>;
  return (
    <dl>
      {lines.map((line) => {
        const [sign = '', meaning = ''] = line.slice(2).split(' | ');
        return <div key={line}><dt><Rich text={sign} /></dt><dd><Rich text={meaning} /></dd></div>;
      })}
    </dl>
  );
}

export function Tutorials() {
  return (
    <div className="tutorials">
      {TUTORIALS[appLanguage()].map(([title, text], i) => (
        <details key={title} name="tutorial" open={i === 0}>
          <summary>{title}</summary>
          <div>{text.trim().split(/\n\n+/).map((part) => <Part key={part} text={part} />)}</div>
        </details>
      ))}
    </div>
  );
}
