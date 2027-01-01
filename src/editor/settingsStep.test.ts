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

test('only pairs of quotation marks change, and nothing else about them', () => {
  const inLanguage = (text: string, from: 'de-DE' | 'en-GB' | 'fr', to: 'de-DE' | 'en-GB' | 'fr') => {
    const w = writer(text);
    w.dispatch(changeSettings(w.state, { ...DEFAULT_SETTINGS, language: from }, { ...DEFAULT_SETTINGS, language: to }));
    return w.state.doc.textContent;
  };
  expect(inLanguage('Ein „Wort“ und “English”.', 'de-DE', 'en-GB')).toBe('Ein “Wort” und “English”.');
  expect(inLanguage('Er sagte: „Das ist ‚gut‘ so“.', 'de-DE', 'en-GB')).toBe('Er sagte: “Das ist ‘gut’ so”.');
  expect(inLanguage('She said “it’s ‘fine’ now”, didn’t she', 'en-GB', 'de-DE')).toBe('She said „it’s ‚fine‘ now“, didn’t she');
  expect(inLanguage('5” and ” alone', 'en-GB', 'de-DE')).toBe('5” and ” alone');
});

test('a quotation mark keeps its own look', () => {
  const state = stateAt(doc(p('a ', schema.text('“b”', [schema.mark('bold')]), ' c')), 'c').apply(stateAt(doc(p('a ', schema.text('“b”', [schema.mark('bold')]), ' c')), 'c').tr.addStoredMark(schema.mark('underline')));
  const after = state.apply(changeSettings(state, DEFAULT_SETTINGS, { ...DEFAULT_SETTINGS, language: 'de-DE' })).doc;
  expect(after.toString()).toBe('doc(paragraph("a ", bold("„b“"), " c"))');
});
