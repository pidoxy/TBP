/** Words typed on a patient's record before a consultation exists. Held in memory only, and handed to the next consultation once. */
let draft = '';
export const keepDraft = (s: string) => { draft = s; };
export const takeDraft = () => { const s = draft; draft = ''; return s; };
