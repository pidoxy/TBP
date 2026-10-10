import { describe, expect, it } from 'vitest';
import { ageYM, ageYears, minutesAgo, relativeDay, sexLetter } from '../lib/format';

const now = new Date('2026-10-09T12:00:00Z');
describe('format helpers', () => {
  it('computes age around birthdays', () => { expect(ageYears('2021-03-04', now)).toBe(5); expect(ageYears('2021-10-10', now)).toBe(4); expect(ageYears('2030-01-01', now)).toBe(0); });
  it('age with months for children only', () => { expect(ageYM('2021-03-04', now)).toBe('5 y 7 m'); expect(ageYM('1990-01-01', now)).toBe('36 y'); });
  it('letters for sex', () => { expect(sexLetter('FEMALE')).toBe('F'); expect(sexLetter('MALE')).toBe('M'); expect(sexLetter('OTHER')).toBe('—'); });
  it('relative days are coarse', () => {
    expect(relativeDay('2026-10-09T01:00:00Z', now)).toEqual({ key: 'today', n: 0 }); expect(relativeDay('2026-10-08T00:00:00Z', now).key).toBe('yesterday');
    expect(relativeDay('2026-10-05T00:00:00Z', now)).toEqual({ key: 'days', n: 4 }); expect(relativeDay('2026-09-18T00:00:00Z', now)).toEqual({ key: 'weeks', n: 3 }); expect(relativeDay('2026-05-01T00:00:00Z', now).key).toBe('months');
  });
  it('minutes ago', () => { expect(minutesAgo('2026-10-09T11:56:00Z', now)).toBe('4 min'); expect(minutesAgo('2026-10-09T09:00:00Z', now)).toBe('3 h'); expect(minutesAgo('2026-10-09T12:00:00Z', now)).toBe('now'); });
});
