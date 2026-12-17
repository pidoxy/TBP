import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { en } from '../lib/strings.en';
import { GUIDE } from '../lib/emergencyGuidance';

/**
 * Grade-6 wording (FR-PUB-06): every English text a member of the public can see, scored with the Flesch–Kincaid grade level.
 * Covers the public triage screens (pub.*), the reviewed phrases the engine uses for public results and follow-up questions,
 * and the offline emergency page. English only: Hausa, Yorùbá, Igbo and Pidgin need native-speaker review (WP-38), not a formula.
 *
 * Rules: the whole public text together scores Grade 6 or below; no single sentence above Grade 8; no sentence over 20 words.
 * Single-word labels ("Continue", "Share") are left out: a formula cannot score them.
 * KEEP lists sentences kept as written on purpose; each is matched exactly, so rewording one brings it back under the rules.
 */
const KEEP: Record<string, string> = {
  'A baby under 2 months with fever, or a child who cannot drink or vomits everything.': 'IMCI danger-sign wording ("vomits everything"); scores 8.4 only because it is one long item',
};
const syllables = (word: string) => {
  const w = word.toLowerCase().replace(/[^a-z]/g, '');
  if (!w) return /\d/.test(word) ? 1 : 0;                 // "112" is read as one short unit
  if (w.length <= 3) return 1;
  const s = w.replace(/(?:[^laeiouy]es|ed|[^laeiouy]e)$/, '').replace(/^y/, '').match(/[aeiouy]{1,2}/g);
  return Math.max(1, s?.length ?? 1);
};
const sentencesOf = (text: string) => text.split(/(?<=[.!?:])\s+|\s+—\s+|\n+/).map((s) => s.trim()).filter((s) => s.split(/\s+/).length >= 3);
const wordsOf = (s: string) => s.split(/\s+/).filter((w) => /[\p{L}\d]/u.test(w));
function grade(sentences: string[]) {
  const words = sentences.flatMap(wordsOf);
  if (!words.length) return 0;
  const syl = words.reduce((n, w) => n + syllables(w), 0);
  return 0.39 * (words.length / sentences.length) + 11.8 * (syl / words.length) - 15.59;
}

// Phrases the engine shows the public (v1/triage.py _public_view and the follow-up questions); CHW-only phrases are not included.
const PUBLIC_PHRASES = ['EMERGENCY_GENERIC', 'CRISIS_SELF_HARM', 'QUESTION_DURATION', 'QUESTION_SEVERITY', 'QUESTION_OTHER', 'URGENCY_SPOKEN_MONITOR',
  'URGENCY_SPOKEN_REFER', 'URGENCY_SPOKEN_URGENT', 'GOTO_HOME', 'GOTO_LOCAL_CLINIC', 'GOTO_DISTRICT_HOSPITAL', 'GOTO_SPECIALISED_FACILITY', 'PUB_CALL_112', 'PUB_HOME_CARE'];
const bank = JSON.parse(readFileSync(join(__dirname, '../../../packages/i18n/redflags/phrasebank.json'), 'utf8')).entries as Record<string, { en: string }>;
const g = GUIDE.en;
const TEXTS: Record<string, string> = {
  ...Object.fromEntries(Object.entries(en).filter(([k]) => k.startsWith('pub.')).map(([k, v]) => [k, String(v)])),
  ...Object.fromEntries(PUBLIC_PHRASES.map((k) => [`phrase ${k}`, bank[k]!.en])),
  'emergency signs': [g.signsTitle, ...g.signs.map((s) => `${s}.`)].join(' '), 'emergency steps': [g.doTitle, ...g.steps].join(' '),
};

describe('public wording is at Grade 6 or below (FR-PUB-06)', () => {
  const all = Object.entries(TEXTS).flatMap(([k, t]) => sentencesOf(t).map((s) => ({ k, s, g: grade([s]), n: wordsOf(s).length })));

  it('covers the public text', () => {
    expect(PUBLIC_PHRASES.every((k) => bank[k]?.en)).toBe(true);
    expect(all.length).toBeGreaterThan(25);
  });

  it('scores Grade 6 or below overall', () => {
    const overall = grade(all.map((x) => x.s));
    console.info(`public wording: ${all.length} sentences, Flesch–Kincaid grade ${overall.toFixed(1)}`);
    expect(overall).toBeLessThanOrEqual(6);
  });

  it('has no sentence above Grade 8 or over 20 words', () => {
    const hard = all.filter((x) => (x.g > 8 || x.n > 20) && !KEEP[x.s]).map((x) => `${x.k} (grade ${x.g.toFixed(1)}, ${x.n} words): ${x.s}`);
    expect(hard).toEqual([]);
  });
});
