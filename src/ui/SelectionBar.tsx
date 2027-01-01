import { Bold, ChevronDown, CodeXml, CornerDownLeft, Italic, Link, Sigma } from 'lucide-react';
import { TextSelection } from 'prosemirror-state';
import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { STYLES, activeStyle, leaveCode, setStyle } from '../editor/commands';
import type { ModuloEditor } from '../editor/editor';
import { actionById, showKeys, type Host } from './actions';
import { StyleItems, runAction } from './Bar';
import { BarButton, Menu } from './parts';
import { useResize } from './useResize';
import { t } from '../i18n';

interface Props {
  editor: ModuloEditor;
  frame: RefObject<HTMLElement | null>;
  host: Host;
}

/** How long a selection has to stay the same before the bar comes. */
const PAUSE = 220;

/** What is most often done with selected words, right next to them. */
export function SelectionBar({ editor, frame, host }: Props) {
  const { state } = editor;
  const { selection } = state;
  const wanted = selection instanceof TextSelection && !selection.empty && editor.writing === editor.view && state.doc.textBetween(selection.from, selection.to, ' ', 'x').trim() !== '';
  const { from, to } = selection;
  const [settled, setSettled] = useState(false);
  const [place, setPlace] = useState<{ left: number; top: number } | null>(null);
  const pressed = useRef(false);
  const bar = useRef<HTMLDivElement>(null);
  const resized = useResize(frame);

  useEffect(() => {
    setSettled(false);
    if (!wanted) return;
    let timer = 0;
    const later = () => {
      clearTimeout(timer);
      timer = window.setTimeout(() => !pressed.current && setSettled(true), PAUSE);
    };
    const down = (event: PointerEvent) => {
      pressed.current = !bar.current?.contains(event.target as Node);
    };
    const up = () => {
      pressed.current = false;
      later();
    };
    const keys = (event: KeyboardEvent) => event.key === 'Escape' && setSettled(false);
    later();
    document.addEventListener('pointerdown', down, true);
    document.addEventListener('pointerup', up, true);
    document.addEventListener('pointercancel', up, true);
    document.addEventListener('keydown', keys);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('pointerdown', down, true);
      document.removeEventListener('pointerup', up, true);
      document.removeEventListener('pointercancel', up, true);
      document.removeEventListener('keydown', keys);
    };
  }, [wanted, from, to]);

  const isShown = wanted && settled;
  useLayoutEffect(() => {
    if (!isShown || !frame.current || !bar.current) return setPlace(null);
    const box = frame.current.getBoundingClientRect();
    const desk = frame.current.parentElement!.getBoundingClientRect();
    const end = editor.view.coordsAtPos(to, -1);
    const start = editor.view.coordsAtPos(from, 1);
    const { offsetWidth: width, offsetHeight: height } = bar.current;
    // Below the selection: iPadOS shows its own menu above it, and the handles need some room too.
    const gap = navigator.maxTouchPoints > 0 ? 20 : 8;
    const below = end.bottom + gap;
    const top = below + height < desk.bottom ? below : start.top - gap - height > desk.top ? start.top - gap - height : desk.bottom - height - 8;
    setPlace({ left: Math.max(4, Math.min((start.top === end.top ? (start.left + end.left) / 2 : end.left) - width / 2, box.right - box.left - width - 4)) , top: top - box.top });
  }, [isShown, editor, from, to, frame, resized, state.doc]);

  if (!isShown) return null;
  const style = activeStyle(state);
  const inCode = selection.$from.parent.type.name === 'code_block' || selection.$to.parent.type.name === 'code_block';
  const button = (id: string, icon: React.ReactNode) => {
    const action = actionById(id);
    if (action.command && !editor.can(action.command) && !action.isActive?.(state)) return null;
    return <BarButton label={action.keys ? `${action.name} (${showKeys(action.keys)})` : action.name} active={action.isActive?.(state)} onPress={() => runAction(action, editor, host)}>{icon}</BarButton>;
  };
  return (
    <div ref={bar} className="selection-bar" role="toolbar" aria-label={t('Selected text')} style={place ?? { visibility: 'hidden' }}>
      <Menu label={t('Style of the selection')} className="style-button" button={<><span>{style && style !== 'caption' ? t(STYLES[style]) : t('Style')}</span><ChevronDown aria-hidden size={16} /></>}>
        {(close) => <StyleItems editor={editor} state={state} host={host} close={close} />}
      </Menu>
      {inCode
        ? <BarButton onPress={() => editor.run(setStyle('body'))}>{t('Turn into text')}</BarButton>
        : <>{button('bold', <Bold aria-hidden />)}{button('italic', <Italic aria-hidden />)}{button('inline-code', <CodeXml aria-hidden />)}{button('link', <Link aria-hidden />)}{button('formula', <Sigma aria-hidden />)}</>}
    </div>
  );
}

/** A way out of a code box that can be seen and tapped. */
export function LeaveCode({ editor, frame }: Omit<Props, 'host'>) {
  const { selection } = editor.state;
  const { $from } = selection;
  const pos = selection.empty && $from.parent.type.name === 'code_block' ? $from.before() : null;
  const [place, setPlace] = useState<{ right: number; top: number } | null>(null);
  const resized = useResize(frame);
  useLayoutEffect(() => {
    const dom = pos === null ? null : editor.view.nodeDOM(pos);
    if (!(dom instanceof HTMLElement) || !frame.current) return setPlace(null);
    const [box, own] = [frame.current.getBoundingClientRect(), dom.getBoundingClientRect()];
    setPlace({ right: box.right - own.right, top: own.bottom - box.top });
  }, [editor, pos, frame, resized, editor.state.doc]);
  if (pos === null || !place) return null;
  return (
    <div className="leave-code" style={place}>
      <BarButton onPress={() => editor.run(leaveCode)}>
        <span><CornerDownLeft aria-hidden size={16} /> {t('Continue below')} <kbd>{showKeys('Mod-Enter')}</kbd></span>
      </BarButton>
    </div>
  );
}
