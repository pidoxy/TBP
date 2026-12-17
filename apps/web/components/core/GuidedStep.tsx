import { useRef } from 'react';
import { useT } from '@/lib/lang';
import { quickAnswers } from '@/lib/guided';

/** One question in the answer column, its choices as the file's bordered cards (FR-TRI-11). A radiogroup: arrows move, Enter/Space/tap sends. */
export function GuidedStep({ question, number, busy, onAnswer }: { question: string; number: number; busy: boolean; onAnswer: (text: string) => void }) {
  const t = useT(); const choices = quickAnswers(question); const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const move = (i: number, d: number) => { const n = (i + d + choices.length) % choices.length; refs.current[n]?.focus(); };
  return (
    <section aria-labelledby="guided-q">
      <span className="sr-only">{t('consult.questionOf', { n: number })}</span>
      <p id="guided-q" className="text-base leading-5 text-ink">{question}</p>
      {choices.length > 0 && (
        <div role="radiogroup" aria-labelledby="guided-q" className="mt-5 grid gap-3 sm:grid-cols-2">
          {choices.map((c, i) => (
            <button key={c.key} ref={(el) => { refs.current[i] = el; }} type="button" role="radio" aria-checked={false} tabIndex={i === 0 ? 0 : -1} disabled={busy}
              onClick={() => onAnswer(c.text)}
              onKeyDown={(e) => { if (e.key === 'ArrowRight' || e.key === 'ArrowDown') { e.preventDefault(); move(i, 1); } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') { e.preventDefault(); move(i, -1); } }}
              className="min-h-[58px] rounded-lg border border-card bg-surface px-5 text-left text-sm leading-5 text-ink hover:bg-brand-50 disabled:text-muted">{c.label}</button>
          ))}
        </div>)}
    </section>
  );
}
