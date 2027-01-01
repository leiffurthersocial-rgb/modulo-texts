import { t } from '../../i18n';
import { sayMathError } from '../../math/say';
import type { Source } from '../../citations/citations';
import type { Segment } from '../../citations/format';
import type { Node } from 'prosemirror-model';
import { NodeSelection } from 'prosemirror-state';
import type { Decoration, EditorView, NodeView, NodeViewConstructor } from 'prosemirror-view';
import { renderMath } from '../../math/render';
import type { Label } from '../../numbering/numbering';
import { mathFieldKey, openMath } from '../mathField';
import { footnoteView, type FootnoteContext } from './footnote';

/** Where the editor gets pictures from. Resolves to null when an image is missing. */
export type ImageSource = (id: string) => Promise<string | null>;

function mathView(display: boolean): NodeViewConstructor {
  return (initial, view, getPos) => {
    const dom = document.createElement(display ? 'div' : 'span');
    dom.className = display ? 'math-block' : 'math-inline';
    const content = dom.appendChild(document.createElement('span'));
    content.className = 'math-content';
    let node = initial;
    let drawn = false;
    const draw = () => {
      const latex = String(node.attrs.latex);
      const { html, error } = latex.trim() ? renderMath(latex, display) : { html: '', error: null };
      // While a command is half typed, the last readable version stays, so the page doesn't jump.
      if (error !== null && drawn && mathFieldKey.getState(view.state)?.pos === getPos()) return;
      drawn = error === null && latex.trim() !== '';
      dom.classList.toggle('is-empty', !latex.trim());
      dom.classList.toggle('is-wrong', error !== null);
      dom.title = error === null ? '' : sayMathError(error);
      if (error !== null) content.textContent = latex;
      else content.innerHTML = latex.trim() ? html : display ? t('Equation') : t('math');
      dom.setAttribute('role', 'math');
      dom.setAttribute('aria-label', latex || t('Empty formula'));
    };
    draw();
    dom.addEventListener('click', (event) => {
      const pos = getPos();
      if (pos === undefined || !view.editable) return;
      event.preventDefault();
      openMath(pos)(view.state, view.dispatch);
    });
    return {
      dom,
      update(next: Node) {
        if (next.type !== node.type) return false;
        const changed = next.attrs.latex !== node.attrs.latex;
        node = next;
        if (changed) draw();
        return true;
      },
      ignoreMutation: () => true,
    } satisfies NodeView;
  };
}

const figureView = (images: ImageSource, onPictureWanted: () => void): NodeViewConstructor => (initial, view, getPos) => {
  const dom = document.createElement('figure');
  const frame = dom.appendChild(document.createElement('div'));
  frame.className = 'figure-image';
  frame.contentEditable = 'false';
  const image = document.createElement('img');
  image.draggable = false;
  frame.addEventListener('click', (event) => {
    const pos = getPos();
    if (pos === undefined) return;
    // Straight after the click, as browsers only open a file window then.
    if (view.editable && (event.target as HTMLElement).closest('.image-missing')) onPictureWanted();
    view.dispatch(view.state.tr.setSelection(NodeSelection.create(view.state.doc, pos)));
    view.focus();
  });
  const caption = dom.appendChild(document.createElement('div'));
  let node = initial;
  const draw = async (reload: boolean) => {
    image.alt = String(node.attrs.alt);
    image.style.width = `${node.attrs.width}%`;
    if (!reload) return;
    const asset = String(node.attrs.asset);
    const url = await images(asset);
    if (asset !== node.attrs.asset) return;
    if (url) image.src = url;
    // A new picture takes its room only now, and would push the caption with the cursor off the screen.
    image.addEventListener('load', () => {
      const pos = getPos();
      if (pos === undefined || view.isDestroyed || !view.hasFocus()) return;
      const { from, to } = view.state.selection;
      if (from >= pos && to <= pos + node.nodeSize) view.dispatch(view.state.tr.scrollIntoView());
    }, { once: true });
    frame.replaceChildren(url ? image : Object.assign(document.createElement('button'), { type: 'button', className: 'image-missing', textContent: asset ? t('Picture not found. Choose it again') : t('Add the picture') }));
  };
  void draw(true);
  return {
    dom,
    contentDOM: caption,
    update(next) {
      if (next.type !== node.type) return false;
      const reload = next.attrs.asset !== node.attrs.asset;
      node = next;
      void draw(reload);
      return true;
    },
    // A click on the picture selects it. The editor would put the cursor into the caption.
    stopEvent: (event) => /^(mouse|pointer|click)/.test(event.type) && frame.contains(event.target as globalThis.Node),
    ignoreMutation: (mutation) => !caption.contains(mutation.target) || mutation.target === dom,
    selectNode: () => dom.classList.add('is-selected'),
    deselectNode: () => dom.classList.remove('is-selected'),
  };
};

const tocView: NodeViewConstructor = (_node, view: EditorView, _getPos, initial) => {
  const dom = document.createElement('nav');
  dom.className = 'toc';
  dom.setAttribute('aria-label', t('Table of contents'));
  let key = '';
  const draw = (decorations: readonly Decoration[]) => {
    const spec = decorations.find((d) => 'entries' in (d.spec as object))?.spec as { title: string; entries: Label[] } | undefined;
    if (!spec) return;
    const nextKey = JSON.stringify([spec.title, spec.entries.map(({ number, text, level }) => [number, text, level])]);
    if (nextKey === key) return;
    key = nextKey;
    const title = Object.assign(document.createElement('p'), { className: 'toc-title', textContent: spec.title });
    const lines = spec.entries.map(({ number, parts, level, id }) => {
      const line = Object.assign(document.createElement('p'), { className: `toc-${level}` });
      line.setAttribute('role', 'link');
      if (number) line.append(Object.assign(document.createElement('span'), { className: 'toc-number', textContent: number }));
      for (const part of parts) {
        const { html, error } = part.math ? renderMath(part.text, false) : { html: '', error: '' };
        if (error === null) line.append(Object.assign(document.createElement('span'), { innerHTML: html }));
        else line.append(part.text);
      }
      line.addEventListener('click', () => view.dom.querySelector(`[data-id="${CSS.escape(id)}"]`)?.scrollIntoView({ block: 'center' }));
      return line;
    });
    const empty = Object.assign(document.createElement('p'), { className: 'toc-empty', textContent: t('Headings will be listed here.') });
    dom.replaceChildren(title, ...(lines.length ? lines : [empty]));
  };
  draw(initial);
  return { dom, update: (next, decorations) => next.type.name === 'toc' && (draw(decorations), true), ignoreMutation: () => true };
};

/** Formatted text with formulas, as in a list of sources. */
export function segmentsToDom(segments: readonly Segment[]): HTMLElement[] {
  return segments.map(({ text, italic, math }) => {
    const { html, error } = math ? renderMath(text, false) : { html: '', error: '' };
    const dom = document.createElement(italic ? 'i' : 'span');
    if (error === null) dom.innerHTML = html;
    else dom.textContent = text;
    return dom;
  });
}

const bibliographyView: NodeViewConstructor = (_node, _view, _getPos, initial) => {
  const dom = document.createElement('section');
  dom.className = 'bibliography';
  let drawn: { title: string; sources: Source[] } | undefined;
  const draw = (decorations: readonly Decoration[]) => {
    const spec = decorations.find((d) => 'sources' in (d.spec as object))?.spec as { title: string; sources: Source[] } | undefined;
    if (!spec || (spec.sources === drawn?.sources && spec.title === drawn.title)) return;
    drawn = spec;
    const title = Object.assign(document.createElement('p'), { className: 'bibliography-title', textContent: spec.title });
    const lines = spec.sources.map(({ label, segments }) => {
      const line = Object.assign(document.createElement('p'), { className: label ? 'source is-numbered' : 'source' });
      const text = document.createElement('span');
      text.append(...segmentsToDom(segments));
      if (label) line.append(Object.assign(document.createElement('span'), { textContent: label }));
      line.append(text);
      return line;
    });
    const empty = Object.assign(document.createElement('p'), { className: 'toc-empty', textContent: t('The sources you cite will be listed here.') });
    dom.replaceChildren(title, ...(lines.length ? lines : [empty]));
  };
  draw(initial);
  return { dom, update: (next, decorations) => next.type.name === 'bibliography' && (draw(decorations), true), ignoreMutation: () => true };
};

const citationView: NodeViewConstructor = (node) => {
  const dom = document.createElement('span');
  dom.dataset.cite = String(node.attrs.key);
  return { dom };
};

export const nodeViews = (images: ImageSource, onPictureWanted: () => void, footnotes: FootnoteContext): Record<string, NodeViewConstructor> => ({
  math_inline: mathView(false),
  math_block: mathView(true),
  figure: figureView(images, onPictureWanted),
  toc: tocView,
  bibliography: bibliographyView,
  citation: citationView,
  footnote: footnoteView(footnotes),
});
