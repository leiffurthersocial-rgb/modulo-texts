import { counted, t } from '../i18n';
import { dropCursor } from 'prosemirror-dropcursor';
import { gapCursor } from 'prosemirror-gapcursor';
import { closeHistory, history, redo, undo } from 'prosemirror-history';
import { keymap } from 'prosemirror-keymap';
import { baseKeymap } from 'prosemirror-commands';
import type { Node } from 'prosemirror-model';
import { EditorState, NodeSelection, Selection, TextSelection, type Command } from 'prosemirror-state';
import { tableEditing } from 'prosemirror-tables';
import { EditorView } from 'prosemirror-view';
import { referenceText } from '../numbering/numbering';
import type { DocumentSettings } from '../schema/settings';
import { find, finder, findKey } from './find';
import { fillIds, uniqueIds } from './ids';
import { typingRules } from './inputRules';
import { onOwnLine, typeOnSelectedNode } from './insert';
import { editorKeys, systemUndo } from './keymap';
import { mathField, mathFieldKey } from './mathField';
import { currentBlock } from './plugins/current';
import { citationsIn, numberingOf, numbers, numbersKey } from './plugins/numbers';
import { copiedText } from './plugins/copy';
import { cleanPastedHtml, lostPictures } from './plugins/paste';
import { pasteBlocks } from './pasteBlocks';
import { pasteBetter } from './pasteText';
import { changeSettings, settingsAfter, SettingsStep } from './settingsStep';
import { sourceList } from './plugins/sourceList';
import { suggest } from './plugins/suggest';
import { emptyLine } from './emptyLine';
import { nodeViews, type ImageSource } from './views';

interface Options {
  place: HTMLElement;
  body: Node;
  settings: DocumentSettings;
  /** The document's sources, as BibTeX. */
  bibliography?: string;
  images: ImageSource;
  /** Whether quotes and dashes are improved while typing. */
  typography?: () => boolean;
  spelling?: boolean;
  /** Asked for a picture for the selected figure, which has none. */
  onPictureWanted?: () => void;
  /** Called with image files that were pasted or dropped. */
  onImages: (files: File[], pos: number | null) => void;
  /** Called when the settings change with the text's history, also by undo. */
  onSettings?: (settings: DocumentSettings) => void;
  /** Called after every change to the document's contents. */
  onChange: (body: Node) => void;
  /** Called when something the person did can't be done completely. */
  onNotice: (message: string) => void;
  /** Sources that came along with pasted text, as BibTeX. */
  onSources?: (bibliography: string) => void;
}

/** The text editor, without any interface around it. */
export class ModuloEditor {
  readonly view: EditorView;
  private settings: DocumentSettings;
  private bibliography: string;
  private readonly listeners = new Set<() => void>();
  /** The editor of an open footnote. */
  private note: EditorView | null = null;
  private keyHandler: ((event: KeyboardEvent) => boolean) | null = null;
  /** Changes whenever a formula is opened, so that the field for it starts fresh. */
  fieldKey = 0;

  constructor({ place, body, settings, bibliography = '', images, typography, spelling = true, onPictureWanted, onImages, onSettings, onChange, onNotice, onSources = () => {} }: Options) {
    this.settings = settings;
    this.bibliography = bibliography;
    const getSettings = () => this.settings;
    let state = EditorState.create({
      doc: body,
      plugins: [
        typingRules(() => getSettings().language, typography),
        suggest(),
        keymap(editorKeys),
        keymap(baseKeymap),
        history({ newGroupDelay: 400 }),
        uniqueIds(),
        sourceList(),
        numbers(() => ({ settings: this.settings, bibliography: this.bibliography })),
        currentBlock(),
        mathField(),
        dropCursor({ color: 'var(--accent)', width: 2 }),
        gapCursor(),
        tableEditing(),
        finder(),
      ],
    });
    const filled = fillIds(state);
    if (filled) state = state.apply(filled.setMeta('addToHistory', false));

    const imageFiles = (data: DataTransfer | null) => [...(data?.files ?? [])].filter((file) => file.type.startsWith('image/'));
    this.view = new EditorView(place, {
      state,
      nodeViews: nodeViews(images, () => onPictureWanted?.(), {
        language: () => this.settings.language,
        referenceTo: (node) => this.referenceTo(node),
        onWriting: (note) => {
          this.note = note;
          queueMicrotask(() => this.notify());
        },
        onSelection: () => this.notify(),
        onKey: (event) => this.keyHandler?.(event) ?? false,
      }),
      attributes: {
        class: 'sheet-text',
        role: 'textbox',
        'aria-multiline': 'true',
        'aria-label': t('Document'),
        spellcheck: String(spelling),
        autocapitalize: 'sentences',
        lang: settings.language,
      },
      dispatchTransaction: (tr) => {
        const wasOpen = mathFieldKey.getState(this.view.state)!.pos !== null;
        const settings = settingsAfter(tr);
        if (settings) this.show(settings);
        const next = this.view.state.applyTransaction(tr);
        if (!wasOpen && mathFieldKey.getState(next.state)!.pos !== null) this.fieldKey++;
        this.view.updateState(next.state);
        if (settings) onSettings?.(settings);
        if (next.transactions.some((t) => t.docChanged)) onChange(next.state.doc);
        this.notify();
      },
      // An empty line that shows a hint has no measurable text in it, and Firefox would scroll to the top instead.
      handleScrollToSelection: (view) => {
        const line = emptyLine(view);
        line?.scrollIntoView({ block: 'nearest' });
        return line !== null;
      },
      handleDOMEvents: { beforeinput: (view, event) => systemUndo(event, view) },
      handleKeyDown: (_view, event) => !event.isComposing && (this.keyHandler?.(event) ?? false),
      // Copies from this editor already have the right shape.
      transformPastedHTML: (html) => (html.includes('data-pm-slice') ? html : cleanPastedHtml(html)),
      clipboardTextSerializer: (slice) => copiedText(slice, (node) => this.referenceTo(node)),
      handlePaste: (view, event, slice) => {
        const { selection, tr, schema } = view.state;
        // Something pasted while a picture or the list of sources is selected goes below it, not in its place.
        if (selection instanceof NodeSelection && selection.node.isBlock && !selection.node.isTextblock) {
          tr.insert(selection.to, schema.nodes.paragraph!.create());
          view.dispatch(tr.setSelection(TextSelection.create(tr.doc, selection.to + 1)));
        }
        const html = event.clipboardData?.getData('text/html') ?? '';
        const lost = lostPictures(html);
        if (lost) onNotice(counted(lost, 'One picture could not come along with the text. Copy it on its own and paste it here, or save it and add it as a figure.', '{n} pictures could not come along with the text. Copy each one on its own and paste it here, or save it and add it as a figure.'));
        const files = imageFiles(event.clipboardData);
        // Word and Excel add a picture of the text they copy. The text is what people want.
        const text = event.clipboardData?.getData('text/plain') ?? '';
        if (!files.length || text) {
          if (pasteBetter(view, html, text, slice, { onNotice, onSources })) return true;
          const pasted = pasteBlocks(view.state, slice);
          if (pasted) view.dispatch(closeHistory(pasted).scrollIntoView().setMeta('paste', true).setMeta('uiEvent', 'paste'));
          return pasted !== null;
        }
        onImages(files, null);
        return true;
      },
      handleDrop: (view, event) => {
        const files = imageFiles(event.dataTransfer);
        if (!files.length) return false;
        event.preventDefault();
        onImages(files, view.posAtCoords({ left: event.clientX, top: event.clientY })?.pos ?? null);
        return true;
      },
      handleClick: (_view, _pos, event) => this.continueBelow(event.clientY),
      handleTextInput: (view, _from, _to, text) => typeOnSelectedNode(text)(view.state, view.dispatch),
      handleClickOn: (_view, _pos, node, _nodePos, event) => {
        if (node.type.name !== 'cross_ref' || !(event.metaKey || event.ctrlKey)) return false;
        this.reveal(String(node.attrs.target));
        return true;
      },
    });
  }

  get state(): EditorState {
    return this.view.state;
  }

  /** Where the cursor is: the text, or an open footnote. */
  get writing(): EditorView {
    return this.note ?? this.view;
  }

  focus(): void {
    this.writing.focus();
  }

  /** What a cross-reference or citation reads as, where it can't be drawn by the numbers themselves. */
  private referenceTo(node: Node): string {
    if (node.type.name === 'citation') return citationsIn(this.state).textOf(node);
    const label = numberingOf(this.state).labels.get(String(node.attrs.target));
    return referenceText(label, node.attrs.form as 'full' | 'number', this.settings.language) ?? '??';
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };
  private notify(): void {
    for (const listener of this.listeners) listener();
  }

  /** Lets an open menu see keys before the text does. Returns a function that ends it. */
  captureKeys(handler: (event: KeyboardEvent) => boolean): () => void {
    this.keyHandler = handler;
    return () => {
      if (this.keyHandler === handler) this.keyHandler = null;
    };
  }

  /** Brings back an earlier version. Undo takes back its settings together with its text. */
  restore(body: Node, settings: DocumentSettings): void {
    const { tr, doc } = this.view.state;
    this.view.dispatch(closeHistory(tr).replaceWith(0, doc.content.size, body.content).step(new SettingsStep(this.settings, settings)));
  }

  /** Shows other contents, for example from another window. Nothing before this can be undone. */
  reset(body: Node): void {
    this.view.updateState(EditorState.create({ doc: body, plugins: this.view.state.plugins }));
    this.notify();
  }

  /** Runs a command and returns the cursor to the text. */
  run(command: Command): boolean {
    const view = this.viewFor(command);
    if (!this.view.editable) return false;
    // Every tap is undone on its own, however fast one follows the other.
    const done = onOwnLine(command)(view.state, (tr) => view.dispatch(tr.docChanged ? closeHistory(tr) : tr), view);
    if (mathFieldKey.getState(this.view.state)!.pos === null) this.focus();
    return done;
  }

  can(command: Command): boolean {
    const view = this.viewFor(command);
    return this.view.editable && onOwnLine(command)(view.state, undefined, view);
  }

  /** Undo always belongs to the whole document. */
  private viewFor(command: Command): EditorView {
    return command === undo || command === redo ? this.view : this.writing;
  }

  private show(settings: DocumentSettings): void {
    this.settings = settings;
    this.view.dom.lang = settings.language;
  }

  /** Changes the settings in a way that undo can take back. */
  changeSettings(settings: DocumentSettings): void {
    if (this.view.editable) this.view.dispatch(changeSettings(this.view.state, this.settings, settings));
  }

  /** Takes over settings that changed elsewhere. */
  setSettings(settings: DocumentSettings): void {
    if (settings === this.settings) return;
    this.show(settings);
    this.view.dispatch(this.view.state.tr.setMeta(numbersKey, true).setMeta('addToHistory', false));
  }

  setBibliography(bibliography: string): void {
    if (bibliography === this.bibliography) return;
    this.bibliography = bibliography;
    this.view.dispatch(this.view.state.tr.setMeta(numbersKey, true).setMeta('addToHistory', false));
  }

  /** Writes the hints and labels on the page again, in the language the app has now. */
  relabel(): void {
    // New functions make ProseMirror draw the parts they are for from scratch.
    const views = Object.entries(this.view.props.nodeViews ?? {}).map(([name, view]) => [name, (...given: Parameters<typeof view>) => view(...given)]);
    this.view.setProps({ nodeViews: Object.fromEntries(views) });
    this.view.dispatch(this.view.state.tr.setMeta(numbersKey, true).setMeta('addToHistory', false));
  }

  setSpelling(on: boolean): void {
    this.view.dom.spellcheck = on;
  }

  setEditable(editable: boolean): void {
    this.view.setProps({ editable: () => editable });
  }

  /** Puts the cursor at the end of the title of a new document, otherwise at the start of the text. */
  focusStart(): void {
    const { doc, tr } = this.view.state;
    this.view.dispatch(tr.setSelection(TextSelection.near(doc.resolve(1))));
    this.view.focus();
  }

  /** Selects a place and brings it into view. One in a footnote opens it. */
  goTo(from: number, to = from): void {
    const { doc, tr } = this.view.state;
    const $from = doc.resolve(Math.min(from, doc.content.size));
    const note = this.noteAround($from.pos);
    const selection = note !== null ? NodeSelection.create(doc, note)
      : $from.nodeAfter?.isAtom && !$from.nodeAfter.isText && to > from ? NodeSelection.create(doc, from)
      : TextSelection.between($from, doc.resolve(Math.min(to, doc.content.size)));
    this.view.dispatch(tr.setSelection(selection));
    this.view.focus();
    this.scrollTo(selection.from, selection instanceof NodeSelection);
  }

  /** The place of the footnote that something stands in. */
  private noteAround(pos: number): number | null {
    const $pos = this.view.state.doc.resolve(pos);
    for (let depth = $pos.depth; depth > 0; depth--) if ($pos.node(depth).type.name === 'footnote') return $pos.before(depth);
    return null;
  }

  private scrollTo(pos: number, isNode: boolean): void {
    // A selected equation is a block of the page. Asked for its place, the editor would name the whole page.
    const node = isNode ? this.view.nodeDOM(pos) : this.view.domAtPos(pos).node;
    (node instanceof HTMLElement ? node : node?.parentElement)?.scrollIntoView({ block: 'center' });
  }

  /** Runs a command of the search and shows the match. The cursor stays in the search field. */
  search(command: Command): void {
    command(this.view.state, this.view.dispatch);
    const { matches, at } = findKey.getState(this.view.state)!;
    const match = matches[at];
    if (!match) return;
    const note = this.noteAround(match.from);
    this.scrollTo(note ?? match.from, note !== null);
  }

  /** Takes the marks away and puts the cursor where the search was. */
  endSearch(): void {
    if (this.view.isDestroyed) return;
    const { matches, at } = findKey.getState(this.view.state)!;
    find('', false)(this.view.state, this.view.dispatch);
    const match = matches[at];
    if (match) this.goTo(match.from, match.to);
  }

  /** A click below the text goes on writing there, also when the document ends with a code box or a table. */
  continueBelow(y: number): boolean {
    const last = this.view.dom.lastElementChild;
    if (!this.view.editable || !last || y <= last.getBoundingClientRect().bottom) return false;
    const { doc, tr, schema } = this.view.state;
    const ends = ['paragraph', 'heading', 'bullet_list', 'ordered_list'].includes(doc.lastChild!.type.name);
    if (!ends) tr.insert(doc.content.size, schema.nodes.paragraph!.create());
    this.view.dispatch(tr.setSelection(Selection.atEnd(tr.doc)).scrollIntoView());
    this.view.focus();
    return true;
  }

  /** Scrolls to a heading, equation, figure or table. */
  reveal(id: string): void {
    const label = numbersKey.getState(this.view.state)!.numbering.labels.get(id);
    if (!label) return;
    const dom = this.view.nodeDOM(label.pos);
    if (dom instanceof HTMLElement) dom.scrollIntoView({ block: 'center' });
  }

  destroy(): void {
    this.listeners.clear();
    this.view.destroy();
  }
}
