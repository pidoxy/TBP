import bank from '@aidcare/i18n/chc/cases.json';
import phrasebank from '@aidcare/i18n/redflags/phrasebank.json';

export type Lang = 'en' | 'pcm' | 'ha' | 'yo' | 'ig';
export type Outcome = 'ACT_NOW' | 'HEALTH_CENTRE' | 'HOME_CARE';
export interface Case {
  id: string; title: string; tier: 'free' | 'course'; desks: ('avatar' | 'shift')[];
  patient: { label: string; age_years: number; age_months?: number; sex: string };
  outcome: Outcome; goto?: string;
  statement: Record<Lang, string>; checks: string[]; learn: string; does: string;
  nso: { source: string; section: string; row: string; page: number; finding: string; judgement: string };
}

export const CASES = bank.cases as Case[];
export const OUTCOMES = bank.outcomes as Record<Outcome, { label: string; phrase: string; goto: string; place: string }>;
export const LANGS: { code: Lang; label: string }[] = [
  { code: 'en', label: 'English' }, { code: 'pcm', label: 'Pidgin' }, { code: 'ha', label: 'Hausa' }, { code: 'yo', label: 'Yorùbá' }, { code: 'ig', label: 'Igbo' },
];
export const ORDER: Outcome[] = ['ACT_NOW', 'HEALTH_CENTRE', 'HOME_CARE'];

const phrases = (phrasebank as { entries: Record<string, Partial<Record<Lang, string>>> }).entries;
/** The same reviewed phrase-bank sentences the real app shows, in the player's language (English fallback). */
export const phrase = (key: string, lang: Lang) => phrases[key]?.[lang] ?? phrases[key]?.en ?? '';

export const cite = (c: Case) => `${c.nso.source} ${c.nso.section}, row ${c.nso.row} (p.${c.nso.page})`;

/** A shift: a shuffled mix with every outcome represented, so guessing one answer never wins. */
export function shift(n: number, rand: () => number = Math.random): Case[] {
  const pool = CASES.filter((c) => c.desks.includes('shift'));
  const shuffled = [...pool].sort(() => rand() - 0.5);
  const pick: Case[] = ORDER.map((o) => shuffled.find((c) => c.outcome === o)!).filter(Boolean);
  for (const c of shuffled) { if (pick.length >= n) break; if (!pick.includes(c)) pick.push(c); }
  return pick.sort(() => rand() - 0.5);
}

export const POINTS = { correct: 100, perSecondLeft: 4, streak: 25 };
export function score(correct: boolean, secondsLeft: number, streak: number, multiplier = 1) {
  if (!correct) return 0;
  return Math.round((POINTS.correct + Math.max(0, secondsLeft) * POINTS.perSecondLeft + (streak >= 2 ? POINTS.streak * (streak - 1) : 0)) * multiplier);
}
