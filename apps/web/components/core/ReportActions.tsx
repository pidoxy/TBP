import { useState } from 'react';
import { api, ApiError } from '@/lib/api';
import { useT } from '@/lib/lang';
import { Copy, FileText, Share2 } from 'lucide-react';
import { Alert, Button } from './ui';

/** Report PDF + shareable referral note (FR-RPT-01/02). Everything is fetched with the session cookie; nothing is put in a URL. */
export function ReportActions({ consultationId }: { consultationId: string }) {
  const t = useT(); const [busy, setBusy] = useState<string | null>(null); const [msg, setMsg] = useState<string | null>(null); const [err, setErr] = useState<string | null>(null);
  async function run(kind: string, fn: () => Promise<void>) {
    setBusy(kind); setErr(null); setMsg(null);
    try { await fn(); } catch (e) { setErr(e instanceof ApiError ? e.message : t('report.failed')); } finally { setBusy(null); }
  }
  const pdf = () => run('pdf', async () => {
    const blob = await api.blob(`/consultations/${consultationId}/report.pdf`);
    const url = URL.createObjectURL(blob); const a = document.createElement('a');
    a.href = url; a.download = `aidcare-report-${consultationId.slice(0, 8)}.pdf`; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 10_000);
  });
  const copy = () => run('copy', async () => { await navigator.clipboard.writeText(await api.text(`/consultations/${consultationId}/referral-note`)); setMsg(t('report.copied')); });
  const wa = () => run('wa', async () => { const note = await api.text(`/consultations/${consultationId}/referral-note`); window.open(`https://wa.me/?text=${encodeURIComponent(note)}`, '_blank', 'noopener,noreferrer'); });
  return (
    <div className="flex flex-col gap-2">
      <div className="grid gap-2">
        <Button variant="secondary" className="justify-start" onClick={() => void pdf()} disabled={!!busy}><FileText size={20} aria-hidden="true" />{t('report.pdf')}</Button>
        <Button variant="secondary" className="justify-start" onClick={() => void copy()} disabled={!!busy}><Copy size={20} aria-hidden="true" />{t('report.copy')}</Button>
        <Button variant="secondary" className="justify-start" onClick={() => void wa()} disabled={!!busy}><Share2 size={20} aria-hidden="true" />{t('report.whatsapp')}</Button>
      </div>
      {msg && <p className="text-sm text-emerald-800" role="status">{msg}</p>}
      {err && <Alert>{err}</Alert>}
    </div>
  );
}
