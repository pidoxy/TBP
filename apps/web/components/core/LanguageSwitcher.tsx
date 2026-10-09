import { UI_LANGS, isDraft, isUiLang } from '@/lib/i18n';
import { useLang } from '@/lib/lang';

export function LanguageSwitcher({ className = '' }: { className?: string }) {
  const { lang, setLang, t } = useLang();
  return (
    <label className={`flex items-center gap-1 text-sm text-slate-700 ${className}`}>
      <span className="sr-only">{t('consult.language')}</span>
      <select aria-label={t('consult.language')} className="min-h-9 rounded-lg border border-slate-300 bg-white px-2" value={lang}
        onChange={(e) => { if (isUiLang(e.target.value)) setLang(e.target.value); }}>
        {UI_LANGS.map((l) => <option key={l.code} value={l.code}>{l.label}{isDraft(l.code) ? ' (draft)' : ''}</option>)}
      </select>
    </label>
  );
}
