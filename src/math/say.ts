import { appLanguage, t } from '../i18n';

/** What is wrong with a formula, in the language of the app. The details only exist in English. */
export function sayMathError(error: string): string {
  const unknown = /^Unknown command:\s*(\S+)/.exec(error)?.[1];
  if (unknown) return t('Unknown command: {name}', { name: unknown });
  return appLanguage() === 'en' ? error : t('This formula isn’t finished yet, or something in it can’t be read.');
}
