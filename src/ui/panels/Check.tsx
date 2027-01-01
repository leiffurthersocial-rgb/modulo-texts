import { useDeferredValue, useMemo } from 'react';
import { checkDocument } from '../../checks/checks';
import type { ModuloEditor } from '../../editor/editor';
import type { ModuloDocument } from '../../schema/document';
import { SidePanel } from '../controls';
import { t } from '../../i18n';

/** What is easily missed, as a list that gets shorter while it is worked through. */
export function Check({ document, editor, className, onClose }: { document: ModuloDocument; editor: ModuloEditor; className: string; onClose: () => void }) {
  const late = useDeferredValue(document);
  const issues = useMemo(() => checkDocument(late), [late]);
  const list = (mistakes: boolean, title: string) => {
    const own = issues.filter(({ isMistake }) => isMistake === mistakes);
    return own.length > 0 && (
      <section>
        <h3>{title}</h3>
        <ul className="issues">
          {own.map(({ text, from, to }, i) => (
            <li key={`${i} ${text}`}>{from === undefined ? <p>{text}</p> : <button type="button" onClick={() => editor.goTo(from, to)}>{text}</button>}</li>
          ))}
        </ul>
      </section>
    );
  };
  return (
    <SidePanel title={t('Check the document')} className={`check-panel ${className}`} onClose={onClose}>
      <div className="tab-panel">
        <p role="status">{issues.length === 0 ? t('Nothing found. References, sources, captions and formulas are all in order.') : t('Choose one to go there. It disappears from the list once it is fixed.')}</p>
        {list(true, t('A reader would notice'))}
        {list(false, t('Worth a look'))}
      </div>
    </SidePanel>
  );
}
