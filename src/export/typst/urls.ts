import engineUrl from '@myriaddreamin/typst-ts-web-compiler/wasm?url';
import { FONT_FILES } from './fonts';

export const WASM_URLS = [engineUrl] as const;
export const fontUrl = (file: string) => `/fonts/${file}`;
/** Everything that is needed to make any PDF. */
export const ENGINE_URLS = [...WASM_URLS, ...new Set(Object.values(FONT_FILES).flat().map(fontUrl))];
