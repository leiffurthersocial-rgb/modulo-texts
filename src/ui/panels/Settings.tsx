import { useState } from 'react';
import { preferences, usePreferences } from '../../app/preferences';
import {
  CITATION_STYLES, FONTS, FONT_SIZES, FORMATS, LANGUAGES, MARGINS, PAPERS, PARAGRAPHS, formatOf, type DocumentSettings, type Format,
} from '../../schema/settings';
import { PageSample, Segments, SidePanel, Stepper, Switch, Tabs } from '../controls';
import { Tutorials } from './Tutorials';
import { formatPercent, APP_LANGUAGES, formatNumber, t, type AppLanguage } from '../../i18n';

const named = <K extends string>(record: Record<K, { name: string } | string>) =>
  (Object.entries(record) as [K, { name: string } | string][]).map(([key, value]): [K, string] => [key, t(typeof value === 'string' ? value : value.name)]);

const SPACINGS = [1.2, 1.35, 1.5, 2];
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
    const usual = Object.fromEntries(Object.entries(change).filter(([key]) => ['language', 'paper', 'citationStyle'].includes(key)));
    if (Object.keys(usual).length) preferences.set({ usual: { ...preferences.get().usual, ...usual } });
  };
  const format = settings && formatOf(settings);

  return (
    <SidePanel title={t('Settings')} className={`settings ${className}`} onClose={onClose}>
      <Tabs label={t('Settings')} tabs={(settings ? ALL : ALL.slice(2)).map(([key, name]) => [key, t(name)] as const)} current={tab} onChange={setTab}>
        {settings && !writable && tab !== 'tutorials' && <p className="notice">{t('This document can only be read here, so its settings can’t be changed.')}</p>}
        {settings && tab === 'look' && (
          <fieldset disabled={!writable}>
            <div className="formats" role="radiogroup" aria-label={t('Format')}>
              {(Object.keys(FORMATS) as Format[]).map((key) => (
                <label key={key}>
                  <input type="radio" name="format" checked={format === key} onChange={() => set(FORMATS[key].settings)} />
                  <PageSample format={key} />
                  <span>{t(FORMATS[key].name)}</span>
                </label>
              ))}
            </div>
            <p className="hint">{format ? `${t(FORMATS[format].about)}.` : t('Your own mix.')} {t('Change it whenever you like. Your text stays the same.')}</p>
            <Segments stacked label={t('Font')} value={settings.font} onChange={(font) => set({ font })}
              options={named(FONTS).map(([key, name]) => [key, <span key={key} style={{ fontFamily: `"${name}"` }}>{name}</span>])} />
            <Stepper label={t('Text size')} value={settings.fontSize} steps={FONT_SIZES} show={(size) => `${formatNumber(size)} pt`} onChange={(fontSize) => set({ fontSize })} />
            <Segments stacked label={t('Line spacing')} value={settings.lineSpacing} onChange={(lineSpacing) => set({ lineSpacing })}
              options={(SPACINGS.includes(settings.lineSpacing) ? SPACINGS : [...SPACINGS, settings.lineSpacing]).map((value) => [value, formatNumber(value)])} />
            <Segments label={t('New paragraphs')} value={settings.paragraphs} options={named(PARAGRAPHS)} onChange={(paragraphs) => set({ paragraphs })} />
            <Switch label={t('Straight right edge')} hint={t('In the PDF, with words divided at the end of lines')} checked={settings.justify} onChange={(justify) => set({ justify })} />
            <Switch label={t('Number the headings')} checked={settings.numberHeadings} onChange={(numberHeadings) => set({ numberHeadings })} />
          </fieldset>
        )}
        {settings && tab === 'page' && (
          <fieldset disabled={!writable}>
            <Segments label={t('Paper size')} value={settings.paper} options={named(PAPERS)} onChange={(paper) => set({ paper })} />
            <Segments stacked label={t('Margins')} value={settings.margins} options={named(MARGINS)} onChange={(margins) => set({ margins })} />
            <Segments label={t('Columns')} hint={t('You write in one. The preview and the PDF show both.')} value={settings.columns} options={[[1, t('One')], [2, t('Two')]]} onChange={(columns) => set({ columns })} />
            <Switch label={t('Title page')} hint={t('Title, authors and abstract on a page of their own')} checked={settings.titlePage} onChange={(titlePage) => set({ titlePage })} />
            <Switch label={t('Page numbers')} checked={settings.pageNumbers} onChange={(pageNumbers) => set({ pageNumbers })} />
            <Switch label={t('Title at the top of each page')} checked={settings.runningHeader} onChange={(runningHeader) => set({ runningHeader })} />
            <Switch label={t('Line numbers')} hint={t('Many journals ask for them in a first version')} checked={settings.lineNumbers} onChange={(lineNumbers) => set({ lineNumbers })} />
            <p className="hint">{t('Open the preview to see the finished pages while you change these.')}</p>
          </fieldset>
        )}
        {tab === 'writing' && (
          <>
            {settings && (
              <fieldset disabled={!writable}>
                <h3>{t('This document')}</h3>
                <label className="setting">
                  <span className="setting-name">{t('Language')}<small>{t('For words such as “Figure”, quotation marks and word division')}</small></span>
                  <select value={settings.language} onChange={(event) => set({ language: event.target.value as DocumentSettings['language'] })}>
                    {named(LANGUAGES).map(([key, name]) => <option key={key} value={key}>{name}</option>)}
                  </select>
                </label>
                <Segments stacked label={t('Citations')} value={settings.citationStyle} options={named(CITATION_STYLES)} onChange={(citationStyle) => set({ citationStyle })} />
              </fieldset>
            )}
            <h3>{t('On this device')}</h3>
            <Segments stacked label={t('Language of the app')} value={device.appLanguage} options={Object.entries(APP_LANGUAGES) as [AppLanguage, string][]} onChange={(appLanguage) => preferences.set({ appLanguage })} />
            <Segments stacked label={t('Appearance')} value={device.appearance} options={[['auto', t('Auto')], ['light', t('Light')], ['dark', t('Dark')]]} onChange={(appearance) => preferences.set({ appearance })} />
            <Stepper label={t('Size on screen')} value={device.zoom} steps={ZOOMS} show={(zoom) => formatPercent(zoom)} onChange={(zoom) => preferences.set({ zoom })} />
            <Switch label={t('Check spelling')} hint={t('By your browser, in the document’s language')} checked={device.spelling} onChange={(spelling) => preferences.set({ spelling })} />
            <Switch label={t('Improve quotes and dashes')} hint={t('Turns "straight" quotes into “curly” ones and -- into –')} checked={device.typography} onChange={(typography) => preferences.set({ typography })} />
          </>
        )}
        {tab === 'tutorials' && <Tutorials />}
      </Tabs>
    </SidePanel>
  );
}
