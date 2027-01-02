import { de } from './de';
import { fr } from './fr';

/** The languages of the app itself. That of a document is one of its settings. */
export const APP_LANGUAGES = { en: 'English', de: 'Deutsch', fr: 'Français' } as const;
export type AppLanguage = keyof typeof APP_LANGUAGES;

/** French puts a space that doesn't break before some signs, and inside its quotation marks. */
export const frenchSpaces = (text: string): string => text.replace(/(?<=\S) (?=[:;!?»%])/g, '\u00a0').replace(/« /g, '«\u00a0');
const WORDS: Record<AppLanguage, Record<string, string>> = { en: {}, de, fr: Object.fromEntries(Object.entries(fr).map(([text, own]) => [text, frenchSpaces(own)])) };
const LOCALES: Record<AppLanguage, string> = { en: 'en-GB', de: 'de', fr: 'fr' };

let current: AppLanguage = 'en';
export const appLanguage = (): AppLanguage => current;
export const setAppLanguage = (language: AppLanguage): void => void (current = language);

/** The language the device is set to, as far as the app has it. */
export function deviceLanguage(codes: readonly string[] = typeof navigator === 'undefined' ? [] : navigator.languages): AppLanguage {
  const found = codes.map((code) => code.slice(0, 2).toLowerCase()).find((code) => Object.hasOwn(APP_LANGUAGES, code));
  return (found as AppLanguage | undefined) ?? 'en';
}

/** An English text in the language of the app, with its gaps filled: t('{name} is damaged.', { name }). */
export function t(text: string, values: Record<string, string | number> = {}): string {
  const found = WORDS[current][text] ?? text;
  return found.replace(/\{(\w+)\}/g, (whole, name: string) => (Object.hasOwn(values, name) ? String(values[name]) : whole));
}

/** One text for exactly one, another for several. {n} is the number. */
export const counted = (n: number, one: string, many: string, values: Record<string, string | number> = {}): string =>
  t(n === 1 ? one : many, { ...values, n: formatNumber(n) });

export const formatNumber = (n: number): string => n.toLocaleString(LOCALES[current]);
export const formatPercent = (share: number): string => share.toLocaleString(LOCALES[current], { style: 'percent' });
export const formatDate = (time: number | Date, options: Intl.DateTimeFormatOptions): string => new Date(time).toLocaleString(LOCALES[current], options);
