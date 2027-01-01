import type { ReactNode } from 'react';
import { t } from '../i18n';
import { actionById, keysOf, showKeys } from './actions';

/** A short text with **bold** words, `signs to type`, {{shortcuts}} of this device and [[names in the app]]. */
export function Rich({ text }: { text: string }): ReactNode {
  return text.split(/(\*\*.+?\*\*|``` ``` ```|`[^`]+`|\{\{.+?\}\}|\[\[.+?\]\])/).map((part, i) => {
    if (part === '``` ``` ```') return <code key={i}>```</code>;
    if (part.startsWith('**')) return <b key={i}>{part.slice(2, -2)}</b>;
    if (part.startsWith('[[')) return <b key={i}>{t(part.slice(2, -2))}</b>;
    if (part.startsWith('`')) return <code key={i}>{part.slice(1, -1)}</code>;
    if (!part.startsWith('{{')) return part;
    const name = part.slice(2, -2);
    // Keys start with a capital letter, as in Mod-Enter, and names of actions don't.
    return <kbd key={i}>{showKeys(/^[A-Z]/.test(name) ? name : keysOf(actionById(name))[0]!)}</kbd>;
  });
}
