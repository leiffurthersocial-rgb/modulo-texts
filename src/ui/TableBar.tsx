import { AlignCenter, AlignLeft, AlignRight, ArrowDown, ArrowLeft, ArrowRight, ArrowUp, TableCellsMerge, TableCellsSplit, Trash2 } from 'lucide-react';
import { isInTable } from 'prosemirror-tables';
import { useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import type { ModuloEditor } from '../editor/editor';
import { currentFigure } from '../editor/insert';
import { t } from '../i18n';
import { actionById, type Host } from './actions';
import { runAction } from './Bar';
import { BarButton } from './parts';
import { useResize } from './useResize';

interface Props {
  editor: ModuloEditor;
  frame: RefObject<HTMLElement | null>;
  host: Host;
}

/** A new line beside the one with the cursor. Turned by its class, as it is the same sign for all four sides. */
const Add = ({ side }: { side: 'above' | 'below' | 'left' | 'right' }) => (
  <svg aria-hidden viewBox="0 0 24 24" className={`add-line is-${side}`} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
    <path d="M12 2.5v8M8 6.5h8" />
    <rect x="3" y="14.5" width="18" height="6.5" rx="1.5" />
  </svg>
);

/**
 * What is done with rows and columns, one tap each. It lies above the table, which starts at the same place however
 * many rows come: so the button for another row stays under the finger.
 */
export function TableBar(props: Props) {
  const { editor } = props;
  if (!isInTable(editor.state) || editor.writing !== editor.view) return null;
  const figure = currentFigure(editor.state);
  return figure && <Tools key={figure.pos} {...props} pos={figure.pos} />;
}

function Tools({ editor, frame, host, pos }: Props & { pos: number }) {
  const { state } = editor;
  const bar = useRef<HTMLDivElement>(null);
  const [place, setPlace] = useState<{ left: number; top: number } | null>(null);
  const resized = useResize(frame);

  useLayoutEffect(() => {
    const desk = frame.current?.parentElement;
    if (!desk) return;
    const measure = () => {
      const dom = editor.view.isDestroyed ? null : editor.view.nodeDOM(pos);
      if (!(dom instanceof HTMLElement) || !frame.current || !bar.current) return;
      const box = frame.current.getBoundingClientRect();
      const visible = desk.getBoundingClientRect();
      const own = dom.getBoundingClientRect();
      const { offsetWidth: width, offsetHeight: height } = bar.current;
      const cursor = editor.view.coordsAtPos(editor.view.state.selection.head);
      // The start of a long table may be out of sight. Then the bar stays at the top, unless the cursor is there.
      let top = Math.max(own.top - height - 6, visible.top + 6);
      if (top > own.top - height && cursor.top < top + height && cursor.bottom > top) top = cursor.bottom + 14;
      const left = Math.round(Math.max(4, Math.min(own.left + own.width / 2 - width / 2 - box.left, box.width - width - 4)));
      setPlace((before) => (before?.left === left && before.top === top - box.top ? before : { left, top: top - box.top }));
    };
    measure();
    desk.addEventListener('scroll', measure, { passive: true });
    return () => desk.removeEventListener('scroll', measure);
  }, [editor, state, pos, frame, resized]);

  const button = (id: string, icon: ReactNode) => {
    const action = actionById(id);
    return <BarButton label={action.name} active={action.isActive?.(state)} disabled={!editor.can(action.command!)} onPress={() => runAction(action, editor, host)}>{icon}</BarButton>;
  };
  const can = (id: string) => editor.can(actionById(id).command!);
  return (
    <div ref={bar} className="selection-bar table-bar" role="toolbar" aria-label={t('Table tools')} style={place ?? { visibility: 'hidden' }}>
      <div role="group" aria-label={t('Row')}>
        <span aria-hidden>{t('Row')}</span>
        {button('row-above', <Add side="above" />)}
        {button('row-add', <Add side="below" />)}
        {button('row-up', <ArrowUp aria-hidden />)}
        {button('row-down', <ArrowDown aria-hidden />)}
        {button('row-delete', <Trash2 aria-hidden />)}
      </div>
      <div role="group" aria-label={t('Column')}>
        <span aria-hidden>{t('Column')}</span>
        {button('column-left', <Add side="left" />)}
        {button('column-add', <Add side="right" />)}
        {button('column-back', <ArrowLeft aria-hidden />)}
        {button('column-forward', <ArrowRight aria-hidden />)}
        {button('column-delete', <Trash2 aria-hidden />)}
        {button('align-left', <AlignLeft aria-hidden />)}
        {button('align-center', <AlignCenter aria-hidden />)}
        {button('align-right', <AlignRight aria-hidden />)}
      </div>
      <div>
        {button(can('merge') ? 'merge' : 'merge-right', <TableCellsMerge aria-hidden />)}
        {can('split') && button('split', <TableCellsSplit aria-hidden />)}
      </div>
    </div>
  );
}
