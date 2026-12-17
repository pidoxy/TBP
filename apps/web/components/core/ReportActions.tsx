import { useState } from 'react';
import { api, ApiError } from '@/lib/api';
import { useT } from '@/lib/lang';
import { Copy, FileText, Share2 } from 'lucide-react';
import { smallBtn } from './chat';
import { Alert } from './ui';

/** A sidebar-style row: icon and Inter 14. */
export const menuRow = 'flex min-h-12 w-full items-center gap-3 rounded-sm px-3 text-left font-ui text-sm text-ink hover:bg-brand-50 disabled:text-muted';

async function savePdf(consultationId: string) {
  const blob = await api.blob(`/consultations/${consultationId}/report.pdf`);
  const url = URL.createObjectURL(blob); const a = document.createElement('a');
  a.href = url; a.download = `aidcare-report-${consultationId.slice(0, 8)}.pdf`; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** "Download as PDF" under the answer, as drawn in the Figma chat. */
export function ReportPdfButton({ consultationId }: { consultationId: string }) {
  const t = useT(); const [busy, setBusy] = useState(false); const [err, setErr] = useState<string | null>(null);
  const go = async () => { setBusy(true); setErr(null); try { await savePdf(consultationId); } catch (e) { setErr(e instanceof ApiError ? e.message : t('report.failed')); } finally { setBusy(false); } };
  return (
    <div>
      <button type="button" onClick={() => void go()} disabled={busy} aria-busy={busy || undefined} className={smallBtn}>{t('start.pdf')}</button>
      {err && <div className="mt-2"><Alert>{err}</Alert></div>}
    </div>
  );
}

/** Report PDF + shareable referral note (FR-RPT-01/02). Everything is fetched with the session cookie; nothing is put in a URL. */
export function ReportActions({ consultationId }: { consultationId: string }) {
  const t = useT(); const [busy, setBusy] = useState<string | null>(null); const [msg, setMsg] = useState<string | null>(null); const [err, setErr] = useState<string | null>(null);
  async function run(kind: string, fn: () => Promise<void>) {
    setBusy(kind); setErr(null); setMsg(null);
    try { await fn(); } catch (e) { setErr(e instanceof ApiError ? e.message : t('report.failed')); } finally { setBusy(null); }
  }
  const pdf = () => run('pdf', () => savePdf(consultationId));
  const copy = () => run('copy', async () => { await navigator.clipboard.writeText(await api.text(`/consultations/${consultationId}/referral-note`)); setMsg(t('report.copied')); });
  const wa = () => run('wa', async () => { const note = await api.text(`/consultations/${consultationId}/referral-note`); window.open(`https://wa.me/?text=${encodeURIComponent(note)}`, '_blank', 'noopener,noreferrer'); });
  return (
    <div className="flex flex-col gap-2">
      <div className="grid gap-1">
        <button type="button" className={menuRow} onClick={() => void pdf()} disabled={!!busy}><FileText size={24} strokeWidth={1.5} aria-hidden="true" />{t('report.pdf')}</button>
        <button type="button" className={menuRow} onClick={() => void copy()} disabled={!!busy}><Copy size={24} strokeWidth={1.5} aria-hidden="true" />{t('report.copy')}</button>
        <button type="button" className={menuRow} onClick={() => void wa()} disabled={!!busy}><Share2 size={24} strokeWidth={1.5} aria-hidden="true" />{t('report.whatsapp')}</button>
      </div>
      {msg && <p className="text-sm text-ink" role="status">{msg}</p>}
      {err && <Alert>{err}</Alert>}
    </div>
  );
}
