/** Plain-language audit sentences (design: raw JSON becomes a sentence, the raw record stays one click away). Pure + tested. */
const SENTENCES: Record<string, string> = {
  'auth.login': 'Signed in', 'auth.logout': 'Signed out', 'auth.login.failed': 'A sign-in attempt failed', 'auth.login.locked': 'An account was locked after too many wrong passwords',
  'auth.signup': 'Created the organisation', 'auth.email.verified': 'Confirmed an email address', 'auth.invite.accepted': 'Accepted an invitation',
  'auth.password.changed': 'Changed a password', 'auth.password.reset_requested': 'Asked for a password reset', 'auth.password.reset': 'Reset a password', 'auth.refresh.reuse_detected': 'A session was ended because it looked stolen',
  'user.invite': 'Invited a team member', 'user.invite.revoked': 'Cancelled an invitation', 'org.update': 'Changed organisation settings',
  'patient.list': 'Opened the patient list', 'patient.view': 'Opened a patient record', 'patient.create': 'Added a patient', 'patient.update': 'Edited a patient',
  'document.list': 'Looked at a patient’s documents', 'document.upload': 'Uploaded a document', 'document.delete': 'Deleted a document',
  'consultation.create': 'Started a consultation', 'consultation.update': 'Changed a consultation', 'consultation.escalate': 'Escalated a consultation to a clinician', 'consultation.complete': 'Ended a consultation',
  'consultation.messages.read': 'Read the messages in a consultation', 'consultation.audio': 'Sent a voice recording to be transcribed',
  'ai.turn': 'The AI assistant answered a message', 'ai.turn.failed': 'The AI assistant could not answer a message',
  'message.review': 'Reviewed an AI result', 'message.flag': 'Reported a problem with an AI result', 'message.speech': 'Listened to a result read aloud',
  'report.pdf': 'Downloaded the PDF report', 'report.referral_note': 'Copied a referral note',
};

export const auditSentence = (action: string): string => SENTENCES[action] ?? action;

export const AUDIT_GROUPS: { key: string; label: string; prefix: string }[] = [
  { key: 'all', label: 'All', prefix: '' }, { key: 'auth', label: 'Sign-in', prefix: 'auth.' }, { key: 'patient', label: 'Patients', prefix: 'patient.' },
  { key: 'consultation', label: 'Consultations', prefix: 'consultation.' }, { key: 'report', label: 'Reports', prefix: 'report.' },
];
