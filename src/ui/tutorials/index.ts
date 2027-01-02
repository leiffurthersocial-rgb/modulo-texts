import { frenchSpaces, type AppLanguage } from '../../i18n';
import { de } from './de';
import { en } from './en';
import { fr } from './fr';

/**
 * A title and a text. The text has paragraphs, lists (- or 1.) and pairs (: sign | meaning).
 * Within them: **bold**, `signs to type`, {{shortcut of an action}} and [[a name in the app]], which is given in English.
 */
export type Topic = [title: string, text: string];

export const TUTORIALS: Record<AppLanguage, Topic[]> = { en, de, fr: fr.map(([title, text]) => [frenchSpaces(title), frenchSpaces(text)]) };
