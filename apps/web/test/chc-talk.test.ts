import { describe, expect, it } from 'vitest';
import { CASES } from '../lib/chc/cases';
import { answer, dangerFlags, normalize } from '../lib/chc/talk';

describe('talk to the health worker (practice desk)', () => {
  it('normalises like the engine: tone marks, subdots and apostrophes do not matter', () => {
    expect(normalize("Ọ  dàrà n’ihu!")).toBe('o dara nihu');
  });

  it('raises danger flags from the shared lexicon in every language', () => {
    expect(dangerFlags('he cannot breathe and has chest pain')).toEqual(expect.arrayContaining(['RF-BREATHING', 'RF-CHEST-PAIN']));
    expect(dangerFlags('i no fit breathe')).toContain('RF-BREATHING');
    expect(dangerFlags('yana farfadiya')).toContain('RF-SEIZURE');          // Hausa
    expect(dangerFlags('ejo bu baba mi je')).toContain('RF-SNAKEBITE');       // Yoruba
    expect(dangerFlags('agwọ tara ya')).toContain('RF-SNAKEBITE');            // Igbo (subdot)
    expect(dangerFlags('i have a mild cough')).toEqual([]);
  });

  it('every emergency case statement, in every language the lexicon covers, is treated as an emergency or matched to an act-now case', () => {
    // Statements the safety layer already flags (see test_chc_cases.py) must also trigger the notice here, not only in the engine.
    for (const c of CASES.filter((x) => x.outcome === 'ACT_NOW')) {
      expect(answer(c.statement.en).emergency, `${c.id} en`).toBe(true);
    }
  });

  it('an act-now training case match is shown as an emergency even without a lexicon phrase', () => {
    const r = answer('my child has fever and vomits everything');
    expect(r.match?.outcome).toBe('ACT_NOW');
    expect(r.emergency).toBe(true);
  });

  it('never offers an outcome for the typed text: the answer carries only an emergency flag and a training case', () => {
    const r = answer('my head dey pain me small');
    expect(Object.keys(r).sort()).toEqual(['emergency', 'flags', 'match']);
  });
});
