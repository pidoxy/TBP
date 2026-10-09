import { describe, expect, it } from 'vitest';
import { quickAnswers } from '../lib/guided';

describe('guided checkup quick answers', () => {
  it('offers yes / no / not sure for yes-no questions', () => {
    expect(quickAnswers('Is the child able to drink or breastfeed?').map((c) => c.key)).toEqual(['yes', 'no', 'unsure']);
    expect(quickAnswers('Does she have a fever?').length).toBe(3);
  });
  it('offers duration buckets', () => {
    expect(quickAnswers('How long has the cough lasted?').map((c) => c.key)).toEqual(['today', '1-2', '3-6', '7+']);
  });
  it('offers severity', () => { expect(quickAnswers('How bad is the pain?').map((c) => c.key)).toEqual(['mild', 'moderate', 'severe']); });
  it('falls back to typing for open questions', () => { expect(quickAnswers('What other symptoms do you notice?')).toEqual([]); });
  it('never returns a choice whose text is empty', () => { for (const q of ['Is it?', 'How long?', 'How bad?']) quickAnswers(q).forEach((c) => expect(c.text.length).toBeGreaterThan(2)); });
});
