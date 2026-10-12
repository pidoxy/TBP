/* "Talk to the health worker" desk of the Lagos Life game: a player types a concern, and the page answers WITHOUT sending it anywhere.
   It is a practice aid, not a triage: it (1) raises an emergency notice when the text contains a danger-sign phrase from the SAME
   reviewed red-flag lexicon the real safety layer uses (every language), or when the closest training case is an emergency, and
   (2) points to the closest fictional training case so the player can practise it. It never shows an outcome ("Home care", ...)
   for the typed text: that would read as advice about a real person, which needs the real triage and its safety rules. */
import lexicon from '@aidcare/i18n/redflags/lexicon.json';
import { CASES, type Case } from './cases';

/** Same idea as the engine's normalize_text: strip tone marks and subdots, lower-case, drop apostrophes, other symbols become spaces. */
export function normalize(text: string): string {
  return text.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/['’‘`ʼ]/g, '').replace(/ı/g, 'i').replace(/ł/g, 'l').replace(/ø/g, 'o').replace(/đ/g, 'd')
    .replace(/[^a-z0-9]+/g, ' ').trim();
}

type Entry = { id: string; phrases: Record<string, string[]> };
const PHRASES: { flag: string; phrase: string }[] = (lexicon as { entries: Entry[] }).entries.flatMap((e) =>
  Object.values(e.phrases).flat().map((p) => ({ flag: e.id, phrase: ` ${normalize(p)} ` })).filter((x) => x.phrase.trim().length > 2));

/** Danger-sign flags found in the text (whole-phrase matches; negation is deliberately NOT handled: over-warning is the safe side). */
export function dangerFlags(text: string): string[] {
  const t = ` ${normalize(text)} `;
  return [...new Set(PHRASES.filter((x) => t.includes(x.phrase)).map((x) => x.flag))];
}

const STOP = new Set(['the', 'and', 'with', 'that', 'this', 'have', 'has', 'been', 'from', 'what', 'when', 'where', 'your', 'their', 'patient', 'person', 'someone', 'dey', 'don', 'for', 'get']);

/** Words of the query that appear in a case's English / Pidgin text, titles and checks (longer words count more). */
function overlap(c: Case, terms: string[]): number {
  const hay = ` ${normalize([c.title, c.statement.en, c.statement.pcm, c.learn, c.checks.join(' ')].join(' '))} `;
  return terms.reduce((n, t) => n + (hay.includes(` ${t} `) ? (t.length > 5 ? 3 : 1) : 0), 0);
}

export function closestCase(text: string): Case | null {
  const terms = [...new Set(normalize(text).split(' ').filter((w) => w.length > 2 && !STOP.has(w)))];
  const ranked = CASES.map((c) => ({ c, n: overlap(c, terms) })).sort((a, b) => b.n - a.n);
  return ranked[0] && ranked[0].n >= 2 ? ranked[0].c : null;
}

export interface TalkAnswer { emergency: boolean; flags: string[]; match: Case | null }

export function answer(text: string): TalkAnswer {
  const flags = dangerFlags(text);
  const match = closestCase(text);
  return { emergency: flags.length > 0 || match?.outcome === 'ACT_NOW', flags, match };
}
