import { history, redo, undo } from 'prosemirror-history';
import { EditorState } from 'prosemirror-state';
import { Step } from 'prosemirror-transform';
import { expect, test } from 'vitest';
import { doc, p } from '../schema/build';
import { schema } from '../schema/schema';
import { DEFAULT_SETTINGS } from '../schema/settings';
import { SettingsStep, changeSettings, settingsAfter } from './settingsStep';
import { stateAt, type } from './testing';

/** Applies transactions and follows the settings, as the editor does. */
function writer(text: string) {
  let state: EditorState = stateAt(doc(p(text)), text, [history()]);
  let settings = DEFAULT_SETTINGS;
  const dispatch = (tr: EditorState['tr']) => {
    settings = settingsAfter(tr) ?? settings;
    state = state.apply(tr);
  };
  return {
    get state() { return state; },
    get settings() { return settings; },
    dispatch,
    type: (words: string) => void (state = type(state, words)),
    undo: () => undo(state, dispatch),
    redo: () => redo(state, dispatch),
  };
}

test('undo takes back a changed setting and leaves the text alone', () => {
  const w = writer('one');
  w.type(' two');
  w.dispatch(changeSettings(w.state, w.settings, { ...w.settings, font: 'source-serif' }));
  w.type(' three');
  w.undo();
  expect(w.state.doc.textContent).toBe('one two');
  expect(w.settings.font).toBe('source-serif');
  w.undo();
  expect(w.settings).toEqual(DEFAULT_SETTINGS);
  expect(w.state.doc.textContent).toBe('one two');
  w.redo();
  expect(w.settings.font).toBe('source-serif');
  w.undo();
  w.undo();
  expect(w.state.doc.textContent).toBe('one');
});

test('quotation marks that were typed follow the language', () => {
  const w = writer('It is “good” and “better”, isn’t it?');
  w.dispatch(changeSettings(w.state, w.settings, { ...w.settings, language: 'de-DE' }));
  expect(w.state.doc.textContent).toBe('It is „good“ and „better“, isn’t it?');
  w.dispatch(changeSettings(w.state, w.settings, { ...w.settings, language: 'fr' }));
  expect(w.state.doc.textContent).toBe('It is «\u00a0good\u00a0» and «\u00a0better\u00a0», isn’t it?');
  w.undo();
  w.undo();
  expect(w.state.doc.textContent).toBe('It is “good” and “better”, isn’t it?');
  expect(w.settings.language).toBe('en-GB');
});

test('the step survives being written down', () => {
  const step = new SettingsStep(DEFAULT_SETTINGS, { ...DEFAULT_SETTINGS, font: 'stix' });
  expect(Step.fromJSON(schema, JSON.parse(JSON.stringify(step.toJSON())))).toEqual(step);
});
