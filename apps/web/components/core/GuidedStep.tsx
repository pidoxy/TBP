import { useRef } from 'react';
import { useT } from '@/lib/lang';
import { quickAnswers } from '@/lib/guided';
import { cx } from './ui';

/** One question, large answers (FR-TRI-11). A radiogroup: arrows move, Enter/Space/tap sends. Open-ended questions fall back to the composer. */
export function GuidedStep({ question, number, busy, onAnswer }: { question: string; number: number; busy: boolean; onAnswer: (text: string) => void }) {
  const t = useT(); const choices = quickAnswers(question); const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const move = (i: number, d: number) => { const n = (i + d + choices.length) % choices.length; refs.current[n]?.focus(); };
  const cols = choices.length === 3 ? 'grid-cols-3' : 'grid-cols-2';
  return (
    <section aria-labelledby="guided-q" className="rounded-t-[20px] border-t border-line bg-surface px-3 pb-1 pt-3">
      <div className="text-sm font-semibold text-muted">{t('consult.questionOf', { n: number })}</div>
      <p id="guided-q" className="mt-0.5 text-xl font-bold leading-snug text-ink">{question}</p>
      {choices.length > 0 ? (
        <>
          <div role="radiogroup" aria-labelledby="guided-q" className={cx('mt-3 grid gap-2', cols)}>
            {choices.map((c, i) => (
              <button key={c.key} ref={(el) => { refs.current[i] = el; }} type="button" role="radio" aria-checked={false} tabIndex={i === 0 ? 0 : -1} disabled={busy}
                onClick={() => onAnswer(c.text)}
                onKeyDown={(e) => { if (e.key === 'ArrowRight' || e.key === 'ArrowDown') { e.preventDefault(); move(i, 1); } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') { e.preventDefault(); move(i, -1); } }}
                className="min-h-14 rounded-md border-[1.5px] border-brand-800 bg-surface px-2 text-lg font-bold text-brand-800 hover:bg-brand-50 active:bg-brand-200 disabled:opacity-50">{c.label}</button>
            ))}
          </div>
          <p className="mt-2 text-sm text-muted">{t('guided.orType')}</p>
        </>) : <p className="mt-1 text-sm text-muted">{t('guided.typeOrSpeak')}</p>}
    </section>
  );
}
