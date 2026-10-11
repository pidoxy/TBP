import { describe, expect, it } from 'vitest';
import { CASES, LANGS, OUTCOMES, ORDER, cite, phrase, score, shift } from '../lib/chc/cases';

describe('community health centre game data', () => {
  it('every case has a statement in every language, a Standing Orders citation and no doses', () => {
    for (const c of CASES) {
      for (const l of LANGS) expect(c.statement[l.code], `${c.id} ${l.code}`).toBeTruthy();
      expect(cite(c)).toMatch(/^CHEW National Standing Orders \(2024\) §\d/);
      expect(c.does + c.learn).not.toMatch(/\d+\s?(mg|ml|mls|g)\b/);
    }
  });

  it('every outcome speaks the reviewed phrase-bank sentence in each language', () => {
    for (const o of ORDER) for (const l of LANGS) expect(phrase(OUTCOMES[o].phrase, l.code), `${o} ${l.code}`).not.toBe('');
  });

  it('a shift always mixes all three outcomes, so pressing one button never wins', () => {
    for (let seed = 1; seed < 40; seed++) {
      let x = seed; const rand = () => ((x = (x * 16807) % 2147483647) / 2147483647);
      const s = shift(8, rand);
      expect(s).toHaveLength(8);
      expect(new Set(s.map((c) => c.id)).size).toBe(8);
      expect(new Set(s.map((c) => c.outcome))).toEqual(new Set(ORDER));
    }
  });

  it('scoring: nothing for a wrong answer; speed, streak and the senior multiplier add up', () => {
    expect(score(false, 20, 3)).toBe(0);
    expect(score(true, 0, 1)).toBe(100);
    expect(score(true, 10, 1)).toBe(140);
    expect(score(true, 10, 3)).toBe(190);
    expect(score(true, 10, 3, 2)).toBe(380);
  });
});
