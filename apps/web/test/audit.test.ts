import { describe, expect, it } from 'vitest';
import { AUDIT_GROUPS, auditSentence } from '../lib/audit';

describe('audit sentences', () => {
  it('turns known keys into sentences and keeps unknown keys readable', () => {
    expect(auditSentence('report.pdf')).toBe('Downloaded the PDF report'); expect(auditSentence('something.new')).toBe('something.new');
  });
  it('every audit action the API writes has a sentence', () => {
    const keys = ['ai.turn', 'ai.turn.failed', 'auth.email.verified', 'auth.invite.accepted', 'auth.login', 'auth.login.failed', 'auth.login.locked', 'auth.logout', 'auth.password.changed', 'auth.password.reset', 'auth.password.reset_requested', 'auth.refresh.reuse_detected', 'auth.signup', 'consultation.audio', 'consultation.complete', 'consultation.create', 'consultation.escalate', 'consultation.messages.read', 'consultation.update', 'document.delete', 'document.list', 'document.upload', 'message.flag', 'message.review', 'message.speech', 'org.update', 'patient.create', 'patient.list', 'patient.update', 'patient.view', 'report.pdf', 'report.referral_note', 'user.invite', 'user.invite.revoked'];
    for (const k of keys) expect(auditSentence(k), k).not.toBe(k);
  });
  it('filter groups are prefixes', () => { expect(AUDIT_GROUPS[0]!.prefix).toBe(''); expect(AUDIT_GROUPS.map((g) => g.prefix).filter(Boolean).every((p) => p.endsWith('.'))).toBe(true); });
});
