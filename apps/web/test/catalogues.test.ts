import { describe, expect, it } from 'vitest';
import { CATALOGUES, makeT, UI_LANGS } from '../lib/i18n';
import { en } from '../lib/strings.en';

const placeholders = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(',');

describe('UI catalogues', () => {
  for (const { code } of UI_LANGS.filter((l) => l.code !== 'en')) {
    const cat = CATALOGUES[code];
    it(`${code}: every key exists in English and keeps the same placeholders`, () => {
      for (const [k, v] of Object.entries(cat)) {
        expect(k in en, `${code}.${k} is not an English key`).toBe(true);
        expect(placeholders(v), `${code}.${k} placeholders`).toBe(placeholders((en as Record<string, string>)[k]!));
        expect(v.trim().length, `${code}.${k} empty`).toBeGreaterThan(0);
      }
    });
    it(`${code}: covers the clinically facing keys`, () => {
      for (const k of Object.keys(en).filter((k) => /^(urgency|light|guided|voice|report)\./.test(k) || k === 'result.draft')) expect(cat[k], `${code} missing ${k}`).toBeTruthy();
    });
    it(`${code}: urgency levels are distinct words (no two levels share a label)`, () => {
      const labels = ['ROUTINE', 'MONITOR', 'REFER', 'URGENT', 'EMERGENCY'].map((u) => cat[`urgency.${u}`]);
      expect(new Set(labels).size).toBe(5);
    });
  }
  it('falls back to English for missing keys and to the key itself as a last resort', () => {
    expect(makeT('ha')('nav.team')).toBe(en['nav.team']);
    expect(makeT('ha')('nope' as never)).toBe('nope');
  });
  it('interpolates variables', () => { expect(makeT('en')('auth.signup.done.body', { email: 'a@b.c' })).toContain('a@b.c'); });
});
