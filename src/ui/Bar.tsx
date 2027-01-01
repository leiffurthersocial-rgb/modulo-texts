import { Bold, ChevronDown, ChevronLeft, Ellipsis, Eye, EyeOff, Italic, List, ListOrdered, Plus, Share, Sigma } from 'lucide-react';
import { useDeferredValue, useMemo } from 'react';
import type { EditorState } from 'prosemirror-state';
import { isInTable } from 'prosemirror-tables';
import { STYLES, activeStyle } from '../editor/commands';
import type { ModuloEditor } from '../editor/editor';
import { currentFigure, removeFigure } from '../editor/insert';
import { countWords } from '../schema/words';
import type { SaveState } from '../storage/autosave';
import { ACTIONS, actionById, showKeys, type Action, type Host } from './actions';
import { BarButton, Menu, MenuItem } from './parts';

interface Props {
  editor: ModuloEditor;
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
  const selected = selection.empty ? 0 : countWords(doc, selection.from, selection.to);
  const number = (n: number) => n.toLocaleString('en');
  return (
    <span className="word-count" data-testid="words">
      {selected ? `${number(selected)} of ${number(all)} words` : `${number(all)} ${all === 1 ? 'word' : 'words'}`}
    </span>
  );
}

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
          hint={action.keys && showKeys(action.keys)}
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
  const width = figure?.node.type.name === 'figure' ? (figure.node.attrs.width as number) : null;

  return (
    <header className="bar" role="toolbar" aria-label="Formatting">
      <div className="bar-start">
        <BarButton label="All documents" onPress={host.leave}>
          <ChevronLeft aria-hidden />
        </BarButton>
        <span className={`save-state save-${save.kind}`} role="status" title={save.kind === 'failed' ? save.message : undefined}>
          {SAVE_TEXT[save.kind]}
        </span>
        <WordCount state={state} />
      </div>

      <div className="bar-tools">
        <Menu
          label="Style"
          className="style-button"
          button={
            <>
              <span>{style === 'caption' ? 'Caption' : style ? STYLES[style] : 'Style'}</span>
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
        <Menu label="More formatting" button={<span className="format-sign">Aa</span>}>
          {(close) => items(['underline', 'superscript', 'subscript', 'smallcaps', 'code', 'link', 'clear'], close)}
        </Menu>
        <Menu label="Insert" className="insert-button" button={<><Plus aria-hidden /> <span>Insert</span></>}>
          {(close) => items(ACTIONS.filter((a) => a.group === 'Insert').map((a) => a.id), close)}
        </Menu>
        {isInTable(state) && (
          <Menu label="Table" className="context-button" button={<><span>Table</span><ChevronDown aria-hidden size={16} /></>}>
            {(close) => items(ACTIONS.filter((a) => a.group === 'Table').map((a) => a.id), close)}
          </Menu>
        )}
        {figure && width !== null && (
          <Menu label="Figure" className="context-button" button={<><span>Figure</span><ChevronDown aria-hidden size={16} /></>}>
            {(close) => (
              <>
                {([['Small', 40], ['Medium', 70], ['Full width', 100]] as const).map(([name, value]) => (
                  <MenuItem
                    key={name}
                    checked={width === value}
                    onPress={() => {
                      close();
                      editor.run((s, dispatch) => {
                        dispatch?.(s.tr.setNodeAttribute(figure.pos, 'width', value));
                        return true;
                      });
                    }}
                  >
                    {name}
                  </MenuItem>
                ))}
                <MenuItem onPress={() => { close(); editor.run(removeFigure); }}>Delete figure</MenuItem>
              </>
            )}
          </Menu>
        )}
      </div>

      <div className="bar-end">
        <BarButton label={`Page preview (${showKeys('Mod-p')})`} active={previewOpen} className="wide-button" onPress={host.togglePreview}>
          {previewOpen ? <EyeOff aria-hidden /> : <Eye aria-hidden />} <span>Preview</span>
        </BarButton>
        <BarButton label={`Export PDF (${showKeys('Mod-Shift-e')})`} className="wide-button primary" onPress={() => host.open('export')}>
          <Share aria-hidden /> <span>PDF</span>
        </BarButton>
        <Menu label="More" align="right" button={<Ellipsis aria-hidden />}>
          {(close) => items(['settings', 'versions', 'save', 'latex', 'markdown', 'undo', 'redo', 'palette', 'shortcuts'], close)}
        </Menu>
      </div>
    </header>
  );
}
