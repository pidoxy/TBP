/** Guided checkup (FR-TRI-11): turn the engine's follow-up question into big one-tap answers. English only until the Lang catalogue (WP-35). */
export interface Choice { key: string; label: string; text: string }

const YES_NO = /^\s*(is|are|was|were|does|do|did|has|have|had|can|could|will|would|any)\b/i;
const DURATION = /\bhow long\b|\bsince when\b|\bhow many days\b|\bfor how long\b/i;
const SEVERITY = /\bhow (bad|severe|strong)\b|\bhow serious\b/i;

export function quickAnswers(question: string): Choice[] {
  const q = question.trim();
  if (DURATION.test(q)) return [
    { key: 'today', label: 'Since today', text: 'It started today.' }, { key: '1-2', label: '1–2 days', text: 'It has been 1 to 2 days.' },
    { key: '3-6', label: '3–6 days', text: 'It has been 3 to 6 days.' }, { key: '7+', label: 'A week or more', text: 'It has been a week or more.' },
  ];
  if (SEVERITY.test(q)) return [
    { key: 'mild', label: 'Mild', text: 'It is mild.' }, { key: 'moderate', label: 'Moderate', text: 'It is moderate.' }, { key: 'severe', label: 'Severe', text: 'It is severe.' },
  ];
  if (YES_NO.test(q) || /\?\s*$/.test(q) && /\b(or not|yes or no)\b/i.test(q)) return [
    { key: 'yes', label: 'Yes', text: 'Yes.' }, { key: 'no', label: 'No', text: 'No.' }, { key: 'unsure', label: 'Not sure', text: 'I am not sure.' },
  ];
  return [];
}
