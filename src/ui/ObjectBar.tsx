import { NodeSelection, TextSelection, type Command } from 'prosemirror-state';
import { useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { sourcesOf } from '../citations/citations';
import type { ModuloEditor } from '../editor/editor';
import { suggestReferenceInstead } from '../editor/plugins/suggest';
import { numberingOf } from '../editor/plugins/numbers';
import { actionById, type Host } from './actions';
import { runAction } from './Bar';
import { BarButton } from './parts';
import { useResize } from './useResize';
import { t } from '../i18n';

interface Props {
  editor: ModuloEditor;
  frame: RefObject<HTMLElement | null>;
  host: Host;
  bibliography: string;
}

/** Changes one thing about the selected object, which stays selected. */
const change = (name: string, value: unknown): Command => (state, dispatch) => {
  const { selection } = state;
  if (!(selection instanceof NodeSelection)) return false;
  const tr = state.tr.setNodeAttribute(selection.from, name, value);
  dispatch?.(tr.setSelection(NodeSelection.create(tr.doc, selection.from)));
  return true;
};
/** Puts the cursor behind the selected object. */
const goOn: Command = (state, dispatch) => {
  dispatch?.(state.tr.setSelection(TextSelection.near(state.doc.resolve(state.selection.to))));
  return true;
};

/** What can be done with a citation, a cross-reference or a picture, right below it once it is tapped. */
export function ObjectBar(props: Props) {
  const { selection } = props.editor.writing.state;
  if (!(selection instanceof NodeSelection) || !['citation', 'cross_ref', 'figure'].includes(selection.node.type.name)) return null;
  // One bar per object, so that a field in it starts fresh.
  return <Bar key={selection.from} {...props} selection={selection} />;
}

function Bar({ editor, frame, host, bibliography, selection }: Props & { selection: NodeSelection }) {
  const { node, from } = selection;
  const view = editor.writing;
  const bar = useRef<HTMLDivElement>(null);
  const [place, setPlace] = useState<{ left: number; top: number } | null>(null);
  const resized = useResize(frame);
  useLayoutEffect(() => {
    const dom = view.nodeDOM(from);
    if (!(dom instanceof HTMLElement) || !frame.current || !bar.current) return;
    const box = frame.current.getBoundingClientRect();
    const own = (node.type.name === 'figure' ? dom.querySelector('.figure-image') ?? dom : dom).getBoundingClientRect();
    const width = bar.current.offsetWidth;
    const height = bar.current.offsetHeight;
    // Below a picture is its caption. So its bar lies on the picture, or above one that is too low for that.
    const top = node.type.name !== 'figure' ? own.bottom + 8 : own.height > height * 2 ? own.bottom - height - 8 : own.top - height - 8;
    setPlace({ left: Math.max(4, Math.min(own.left + own.width / 2 - width / 2 - box.left, box.width - width - 4)), top: top - box.top });
  }, [view, from, node, frame, resized]);

  const button = (id: string, name?: string) => {
    const action = actionById(id);
    return <BarButton active={action.isActive?.(editor.state)} onPress={() => runAction(action, editor, host)}>{name ? t(name) : action.name}</BarButton>;
  };
  const attrs = node.attrs as Record<string, unknown>;
  let content: React.ReactNode;
  if (node.type.name === 'citation') {
    const entry = sourcesOf(bibliography).entries.get(String(attrs.key));
    content = entry ? (
      <>
        <label className="bar-field">
          <span>{t('Page')}</span>
          <input
            type="text"
            value={String(attrs.page)}
            autoComplete="off"
            placeholder="12"
            onChange={(event) => change('page', event.target.value)(view.state, view.dispatch)}
            onKeyDown={(event) => {
              if (event.key !== 'Enter' && event.key !== 'Escape') return;
              event.preventDefault();
              event.stopPropagation();
              editor.run(goOn);
            }}
          />
        </label>
        <BarButton active={attrs.named === true} onPress={() => editor.run(change('named', attrs.named !== true))}>{t('Name in the sentence')}</BarButton>
        <BarButton onPress={() => editor.run(suggestReferenceInstead)}>{t('Cite another')}</BarButton>
      </>
    ) : (
      <>
        <span className="bar-note">{t('“{key}” isn’t among your sources.', { key: String(attrs.key) })}</span>
        <BarButton onPress={() => host.open('sources')}>{t('Add it')}</BarButton>
        <BarButton onPress={() => editor.run(suggestReferenceInstead)}>{t('Cite another')}</BarButton>
      </>
    );
  } else if (node.type.name === 'cross_ref') {
    const target = numberingOf(editor.state).labels.get(String(attrs.target));
    content = (
      <>
        {!target && <span className="bar-note">{t('What this pointed to was deleted.')}</span>}
        {target?.number && <BarButton active={attrs.form === 'number'} onPress={() => editor.run(change('form', attrs.form === 'number' ? 'full' : 'number'))}>{t('Only the number')}</BarButton>}
        {target && <BarButton onPress={() => editor.reveal(target.id)}>{t('Go there')}</BarButton>}
        <BarButton onPress={() => editor.run(suggestReferenceInstead)}>{t('Refer to another')}</BarButton>
      </>
    );
  } else {
    content = attrs.asset ? (
      <>
        {button('figure-small', 'Small')}
        {button('figure-medium', 'Medium')}
        {button('figure-full', 'Full width')}
        {button('figure-replace', 'Replace')}
        {button('figure-describe', 'Describe')}
      </>
    ) : button('figure-replace', 'Choose a picture');
  }
  return <div ref={bar} className="selection-bar object-bar" role="toolbar" aria-label={node.type.name === 'citation' ? t('Citation') : node.type.name === 'cross_ref' ? t('Cross-reference') : t('Picture')} style={place ?? { visibility: 'hidden' }}>{content}</div>;
}
