import { useT } from '@/lib/lang';
import { quickAnswers } from '@/lib/guided';
import { Button } from './ui';

/** One question, big tap targets (FR-TRI-11). Falls back to the normal text box when the question is open-ended. */
export function GuidedStep({ question, busy, onAnswer }: { question: string; busy: boolean; onAnswer: (text: string) => void }) {
  const t = useT(); const choices = quickAnswers(question);
  return (
    <section aria-live="polite" className="mb-3 rounded-2xl border-2 border-emerald-700 bg-white p-4">
      <div className="text-xs font-semibold uppercase tracking-wide text-emerald-800">{t('guided.next')}</div>
      <p className="mt-1 text-xl font-semibold text-slate-900">{question}</p>
      {choices.length > 0 ? (
        <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
          {choices.map((c) => <Button key={c.key} className="min-h-14 text-lg" onClick={() => onAnswer(c.text)} disabled={busy}>{c.label}</Button>)}
        </div>) : <p className="mt-2 text-sm text-slate-600">{t('guided.typeOrSpeak')}</p>}
      {choices.length > 0 && <p className="mt-2 text-sm text-slate-600">{t('guided.orType')}</p>}
    </section>
  );
}
