import { Bold, ChevronDown, ChevronLeft, Ellipsis, Eye, EyeOff, Italic, List, ListOrdered, ListTree, Plus, Redo2, Share, Sigma, Undo2 } from 'lucide-react';
import { useDeferredValue, useLayoutEffect, useMemo, useRef } from 'react';
import type { EditorState } from 'prosemirror-state';
import { isInTable } from 'prosemirror-tables';
import { STYLES, activeStyle } from '../editor/commands';
import type { ModuloEditor } from '../editor/editor';
import { currentFigure } from '../editor/insert';
import { numberingOf } from '../editor/plugins/numbers';
import { countSelected, countWords } from '../schema/words';
import type { SaveState } from '../storage/autosave';
import { ACTIONS, actionById, showKeys, type Action, type Host } from './actions';
import { ActionIcon } from './icons';
import { BarButton, Menu, MenuItem } from './parts';
import { counted, formatNumber, t } from '../i18n';

interface Props {
  editor: ModuloEditor;
  /** The state of the text or footnote the cursor is in. */
  state: EditorState;
  host: Host;
  save: SaveState;
  previewOpen: boolean;
}

export function runAction(action: Action, editor: ModuloEditor, host: Host): void {
  if (action.host) action.host(host);
  else if (action.command) editor.run(action.command);
}

export function StyleItems({ editor, state, host, close }: { editor: ModuloEditor; state: EditorState; host: Host; close: () => void }) {
  return ACTIONS.filter((action) => action.group === 'Style').map((action) => {
    const active = action.isActive!(state);
    return (
      <MenuItem
        key={action.id}
        hint={action.keys && showKeys(action.keys)}
        checked={active}
        disabled={!active && !editor.can(action.command!)}
        onPress={() => {
          close();
          runAction(action, editor, host);
        }}
      >
        <span className={`style-sample style-${action.id}`}>{action.name}</span>
      </MenuItem>
    );
  });
}

const SAVE_TEXT: Record<SaveState['kind'], string> = {
  saved: 'Saved',
  saving: 'Saving',
  failed: 'Not saved',
  conflict: 'Not saved',
};

function WordCount({ state }: { state: EditorState }) {
  const { doc, selection } = useDeferredValue(state);
  const all = useMemo(() => countWords(doc), [doc]);
  const selected = countSelected(selection);
  return (
    <span className="word-count" data-testid="words">
      {selected ? counted(selected, '{n} word of {all}', '{n} words of {all}', { all: formatNumber(all) }) : counted(all, '{n} word', '{n} words')}
    </span>
  );
}

/** The headings, to see the whole document at a glance and get around in it. */
function Outline({ editor }: { editor: ModuloEditor }) {
  const headings = numberingOf(editor.state).ordered.filter(({ kind }) => kind === 'heading');
  const at = editor.state.selection.from;
  const current = headings.findLast(({ pos }) => pos < at);
  return (
    <Menu label={t('Headings')} className="outline-button" button={<ListTree aria-hidden />}>
      {(close) => headings.length === 0
        ? <p className="picker-empty">{t('The headings of your document will be listed here.')}</p>
        : headings.map(({ pos, level, number, text }) => (
          <MenuItem key={pos} checked={pos === current?.pos} onPress={() => {
            close();
            editor.goTo(pos + 1);
          }}>
            <span className={`outline-${level}`}>{number && <b>{number}</b>}{text.trim() || t('Empty heading')}</span>
          </MenuItem>
        ))}
    </Menu>
  );
}

/** Redo has its own button where the bar has the room. */
const MORE = [['redo'], ['settings', 'find', 'check', 'versions'], ['save', 'latex', 'markdown'], ['palette', 'shortcuts', 'tutorials']];

export function Bar({ editor, state, host, save, previewOpen }: Props) {
  const style = activeStyle(state);
  const toggle = (id: string, icon: React.ReactNode) => {
    const action = actionById(id);
    return (
      <BarButton
        label={action.keys ? `${action.name} (${showKeys(action.keys)})` : action.name}
        active={action.isActive?.(state)}
        disabled={!editor.can(action.command!) && !action.isActive?.(state)}
        onPress={() => runAction(action, editor, host)}
      >
        {icon}
      </BarButton>
    );
  };
  const items = (ids: string[], close: () => void) =>
    ids.map((id) => {
      const action = actionById(id);
      return (
        <MenuItem
          key={id}
          icon={<ActionIcon id={id} />}
          hint={action.keys && showKeys(action.keys)}
          checked={(action.group === 'Figure' || id === 'heading-number') && action.isActive ? action.isActive(state) : undefined}
          disabled={action.command && !editor.can(action.command)}
          onPress={() => {
            close();
            runAction(action, editor, host);
          }}
        >
          {action.name}
        </MenuItem>
      );
    });

  const figure = currentFigure(state);

  // Panels start below the bar, which has more than one row in a narrow window.
  const bar = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const observer = new ResizeObserver(() => document.documentElement.style.setProperty('--bar-height', `${bar.current?.offsetHeight ?? 0}px`));
    observer.observe(bar.current!);
    return () => observer.disconnect();
  }, []);

  return (
    <header ref={bar} className="bar" role="toolbar" aria-label={t('Formatting')}>
      <div className="bar-start">
        <BarButton label={t('All documents')} onPress={host.leave}>
          <ChevronLeft aria-hidden />
        </BarButton>
        <Outline editor={editor} />
        <span className={`save-state save-${save.kind}`} role={save.kind === 'failed' || save.kind === 'conflict' ? 'status' : undefined} title={save.kind === 'failed' ? save.message : undefined}>
          {t(SAVE_TEXT[save.kind])}
        </span>
        <WordCount state={editor.state} />
      </div>

      <div className="bar-tools">
        <span className="bar-history">
          {toggle('undo', <Undo2 aria-hidden />)}
          {toggle('redo', <Redo2 aria-hidden />)}
        </span>
        <Menu
          label={t('Style')}
          className="style-button"
          button={
            <>
              <span>{style === 'caption' ? t('Caption') : style ? t(STYLES[style]) : t('Style')}</span>
              <ChevronDown aria-hidden size={16} />
            </>
          }
        >
          {(close) => <StyleItems editor={editor} state={state} host={host} close={close} />}
        </Menu>
        {toggle('bold', <Bold aria-hidden />)}
        {toggle('italic', <Italic aria-hidden />)}
        {toggle('formula', <Sigma aria-hidden />)}
        <span className="bar-lists">
          {toggle('bullets', <List aria-hidden />)}
          {toggle('numbers', <ListOrdered aria-hidden />)}
        </span>
        <Menu label={t('More formatting')} button={<span className="format-sign">Aa</span>}>
          {(close) => items(['underline', 'superscript', 'subscript', 'smallcaps', 'inline-code', 'link', 'heading-number', 'clear'], close)}
        </Menu>
        <Menu label={t('Insert')} className="insert-button" button={<><Plus aria-hidden /> <span>{t('Insert')}</span></>}>
          {(close) => items(ACTIONS.filter((a) => a.group === 'Insert').map((a) => a.id), close)}
        </Menu>
      </div>

      <div className="bar-end">
        {isInTable(state) && (
          <Menu label={t('Table')} className="context-button" button={<><span>{t('Table')}</span><ChevronDown aria-hidden size={16} /></>}>
            {(close) => items(['header-row', 'merge', 'merge-right', 'merge-below', 'split', 'table-delete'], close)}
          </Menu>
        )}
        {figure?.node.type.name === 'figure' && (
          <Menu label={t('Figure')} className="context-button" button={<><span>{t('Figure')}</span><ChevronDown aria-hidden size={16} /></>}>
            {(close) => items(ACTIONS.filter((a) => a.group === 'Figure').map((a) => a.id), close)}
          </Menu>
        )}
        <BarButton label={`${t('Page preview')} (${showKeys('Mod-p')})`} active={previewOpen} className="wide-button preview-button" onPress={host.togglePreview}>
          {previewOpen ? <EyeOff aria-hidden /> : <Eye aria-hidden />} <span>{t('Preview')}</span>
        </BarButton>
        <BarButton label={`${t('Export PDF')} (${showKeys('Mod-Shift-e')})`} className="wide-button primary" onPress={() => host.open('export')}>
          <Share aria-hidden /> <span>PDF</span>
        </BarButton>
        <Menu label={t('More')} align="right" button={<Ellipsis aria-hidden />}>
          {(close) => MORE.map((ids) => <div key={ids[0]} role="group" className={`menu-group ${ids[0] === 'redo' ? 'only-narrow' : ''}`}>{items(ids, close)}</div>)}
        </Menu>
      </div>
    </header>
  );
}
