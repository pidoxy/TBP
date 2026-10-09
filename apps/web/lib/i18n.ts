import { en, type StringKey } from './strings.en';
import { ha } from './catalogues/ha';
import { ig } from './catalogues/ig';
import { pcm } from './catalogues/pcm';
import { yo } from './catalogues/yo';

export type TFn = (key: StringKey, vars?: Record<string, string | number>) => string;
export type UiLang = 'en' | 'ha' | 'yo' | 'ig' | 'pcm';
export const UI_LANGS: { code: UiLang; label: string }[] = [
  { code: 'en', label: 'English' }, { code: 'ha', label: 'Hausa' }, { code: 'yo', label: 'Yorùbá' }, { code: 'ig', label: 'Igbo' }, { code: 'pcm', label: 'Nigerian Pidgin' },
];
/** Non-English catalogues are machine-drafted until a native speaker signs them off (WP-38); the UI says so. */
export const CATALOGUES: Record<UiLang, Record<string, string>> = { en, ha, yo, ig, pcm };
export const isDraft = (l: UiLang) => l !== 'en';
export const isUiLang = (v: unknown): v is UiLang => typeof v === 'string' && v in CATALOGUES;

export function makeT(lang: UiLang = 'en'): TFn {
  const cat = CATALOGUES[lang];
  return (key, vars) => {
    let s = cat[key] ?? en[key] ?? key;
    if (vars) for (const [k, v] of Object.entries(vars)) s = s.replaceAll(`{${k}}`, String(v));
    return s;
  };
}
