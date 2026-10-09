import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { isUiLang, makeT, type TFn, type UiLang } from './i18n';

const KEY = 'aid_ui_lang';
interface LangCtx { lang: UiLang; setLang(l: UiLang): void; t: TFn }
const Ctx = createContext<LangCtx>({ lang: 'en', setLang: () => {}, t: makeT('en') });

/** UI language is a per-device convenience (localStorage, never sent anywhere); the consultation's own language setting is separate. */
export function LangProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<UiLang>('en');
  useEffect(() => { try { const v = localStorage.getItem(KEY); if (isUiLang(v)) setLangState(v); } catch { /* private mode */ } }, []);
  const setLang = useCallback((l: UiLang) => { setLangState(l); try { localStorage.setItem(KEY, l); } catch { /* ignore */ } if (typeof document !== 'undefined') document.documentElement.lang = l === 'pcm' ? 'en' : l; }, []);
  useEffect(() => { document.documentElement.lang = lang === 'pcm' ? 'en' : lang; }, [lang]);
  const value = useMemo(() => ({ lang, setLang, t: makeT(lang) }), [lang, setLang]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
export const useLang = () => useContext(Ctx);
export const useT = (): TFn => useContext(Ctx).t;
