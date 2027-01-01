import { useState } from 'react';
import { preferences, usePreferences } from '../../app/preferences';
import {
  CITATION_STYLES, FONTS, FONT_SIZES, FORMATS, LANGUAGES, MARGINS, PAPERS, PARAGRAPHS, formatOf, type DocumentSettings, type Format,
} from '../../schema/settings';
import { PageSample, Segments, SidePanel, Stepper, Switch, Tabs } from '../controls';
import { Tutorials } from './Tutorials';

const named = <K extends string>(record: Record<K, { name: string } | string>) =>
  (Object.entries(record) as [K, { name: string } | string][]).map(([key, value]): [K, string] => [key, typeof value === 'string' ? value : value.name]);

const SPACINGS = [[1.2, 'Tight'], [1.35, 'Normal'], [1.5, 'Loose'], [2, 'Double']] as const;
const ZOOMS = [0.9, 1, 1.1, 1.2, 1.35, 1.5, 1.75, 2];

type Tab = 'look' | 'page' | 'writing' | 'tutorials';
const ALL: readonly (readonly [Tab, string])[] = [['look', 'Look'], ['page', 'Page'], ['writing', 'Writing'], ['tutorials', 'Tutorials']];

interface Props {
  /** The settings of the open document. Left out where there is none. */
  settings?: DocumentSettings;
  writable?: boolean;
  start?: Tab;
  className?: string;
  onChange?: (settings: DocumentSettings) => void;
  onClose: () => void;
}

export function Settings({ settings, writable = true, start, className = '', onChange, onClose }: Props) {
  const [tab, setTab] = useState<Tab>(start ?? (settings ? 'look' : 'writing'));
  const device = usePreferences();
  const set = (change: Partial<DocumentSettings>) => {
    if (!settings) return;
    const next = { ...settings, ...change };
    onChange?.(next);
    const { language, paper, citationStyle } = next;
    if (['language', 'paper', 'citationStyle'].some((key) => key in change)) preferences.set({ usual: { language, paper, citationStyle } });
  };
  const format = settings && formatOf(settings);

  return (
    <SidePanel title="Settings" className={`settings ${className}`} onClose={onClose}>
      <Tabs label="Settings" tabs={settings ? ALL : ALL.slice(2)} current={tab} onChange={setTab}>
        {settings && !writable && tab !== 'tutorials' && <p className="notice">This document can only be read here, so its settings can’t be changed.</p>}
        {settings && tab === 'look' && (
          <fieldset disabled={!writable}>
            <div className="formats" role="radiogroup" aria-label="Format">
              {(Object.keys(FORMATS) as Format[]).map((key) => (
                <label key={key}>
                  <input type="radio" name="format" checked={format === key} onChange={() => set(FORMATS[key].settings)} />
                  <PageSample format={key} />
                  <span>{FORMATS[key].name}</span>
                </label>
              ))}
            </div>
            <p className="hint">{format ? `${FORMATS[format].about}.` : 'Your own mix.'} Change it whenever you like. Your text stays the same.</p>
            <Segments stacked label="Font" value={settings.font} onChange={(font) => set({ font })}
              options={named(FONTS).map(([key, name]) => [key, <span key={key} style={{ fontFamily: `"${name}"` }}>{name}</span>])} />
            <Stepper label="Text size" value={settings.fontSize} steps={FONT_SIZES} show={(size) => `${size} pt`} onChange={(fontSize) => set({ fontSize })} />
            <Segments stacked label="Line spacing" value={settings.lineSpacing} onChange={(lineSpacing) => set({ lineSpacing })}
              options={SPACINGS.some(([value]) => value === settings.lineSpacing) ? SPACINGS : [...SPACINGS, [settings.lineSpacing, String(settings.lineSpacing)]]} />
            <Segments label="New paragraphs" value={settings.paragraphs} options={named(PARAGRAPHS)} onChange={(paragraphs) => set({ paragraphs })} />
            <Switch label="Straight right edge" hint="In the PDF, with words divided at the end of lines" checked={settings.justify} onChange={(justify) => set({ justify })} />
            <Switch label="Number the headings" checked={settings.numberHeadings} onChange={(numberHeadings) => set({ numberHeadings })} />
          </fieldset>
        )}
        {settings && tab === 'page' && (
          <fieldset disabled={!writable}>
            <Segments label="Paper" value={settings.paper} options={named(PAPERS)} onChange={(paper) => set({ paper })} />
            <Segments stacked label="Margins" value={settings.margins} options={named(MARGINS)} onChange={(margins) => set({ margins })} />
            <Segments label="Columns" hint="You write in one. The preview and the PDF show both." value={settings.columns} options={[[1, 'One'], [2, 'Two']]} onChange={(columns) => set({ columns })} />
            <Switch label="Title page" hint="Title, authors and abstract on a page of their own" checked={settings.titlePage} onChange={(titlePage) => set({ titlePage })} />
            <Switch label="Page numbers" checked={settings.pageNumbers} onChange={(pageNumbers) => set({ pageNumbers })} />
            <Switch label="Title at the top of each page" checked={settings.runningHeader} onChange={(runningHeader) => set({ runningHeader })} />
            <Switch label="Line numbers" hint="Many journals ask for them in a first version" checked={settings.lineNumbers} onChange={(lineNumbers) => set({ lineNumbers })} />
            <p className="hint">Open the preview to see the finished pages while you change these.</p>
          </fieldset>
        )}
        {tab === 'writing' && (
          <>
            {settings && (
              <fieldset disabled={!writable}>
                <h3>This document</h3>
                <label className="setting">
                  <span className="setting-name">Language<small>For words such as “Figure”, quotation marks and word division</small></span>
                  <select value={settings.language} onChange={(event) => set({ language: event.target.value as DocumentSettings['language'] })}>
                    {named(LANGUAGES).map(([key, name]) => <option key={key} value={key}>{name}</option>)}
                  </select>
                </label>
                <Segments stacked label="Citations" value={settings.citationStyle} options={named(CITATION_STYLES)} onChange={(citationStyle) => set({ citationStyle })} />
              </fieldset>
            )}
            <h3>On this device</h3>
            <Segments label="Appearance" value={device.appearance} options={[['auto', 'Auto'], ['light', 'Light'], ['dark', 'Dark']]} onChange={(appearance) => preferences.set({ appearance })} />
            <Stepper label="Size on screen" value={device.zoom} steps={ZOOMS} show={(zoom) => `${Math.round(zoom * 100)}%`} onChange={(zoom) => preferences.set({ zoom })} />
            <Switch label="Check spelling" hint="By your browser, in the document’s language" checked={device.spelling} onChange={(spelling) => preferences.set({ spelling })} />
            <Switch label="Improve quotes and dashes" hint={'Turns "straight" quotes into “curly” ones and -- into –'} checked={device.typography} onChange={(typography) => preferences.set({ typography })} />
          </>
        )}
        {tab === 'tutorials' && <Tutorials />}
      </Tabs>
    </SidePanel>
  );
}
