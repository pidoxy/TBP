/** Small display helpers shared by list screens. Pure, so they are unit-tested. */
export function ageYears(dob: string | Date, now = new Date()): number {
  const d = new Date(dob); let a = now.getFullYear() - d.getFullYear();
  if (now.getMonth() < d.getMonth() || (now.getMonth() === d.getMonth() && now.getDate() < d.getDate())) a--;
  return Math.max(0, a);
}
export const sexLetter = (g: string) => (g === 'FEMALE' ? 'F' : g === 'MALE' ? 'M' : '—');

/** "today", "2 days ago", "1 week ago" — coarse on purpose (a CHW needs recency, not seconds). */
export function relativeDay(at: string | Date, now = new Date()): { key: 'today' | 'yesterday' | 'days' | 'weeks' | 'months'; n: number } {
  const days = Math.floor((now.getTime() - new Date(at).getTime()) / 86_400_000);
  if (days <= 0) return { key: 'today', n: 0 };
  if (days === 1) return { key: 'yesterday', n: 1 };
  if (days < 14) return { key: 'days', n: days };
  if (days < 60) return { key: 'weeks', n: Math.floor(days / 7) };
  return { key: 'months', n: Math.floor(days / 30) };
}

export function minutesAgo(at: string | Date, now = new Date()): string {
  const m = Math.max(0, Math.round((now.getTime() - new Date(at).getTime()) / 60000));
  if (m < 1) return 'now'; if (m < 60) return `${m} min`; const h = Math.round(m / 60); return h < 24 ? `${h} h` : `${Math.round(h / 24)} d`;
}

/** "5 y 7 m" for children, "34 y" for adults. */
export function ageYM(dob: string | Date, now = new Date()): string {
  const d = new Date(dob); let y = now.getFullYear() - d.getFullYear(); let m = now.getMonth() - d.getMonth();
  if (now.getDate() < d.getDate()) m--; if (m < 0) { y--; m += 12; }
  y = Math.max(0, y);
  return y < 18 ? `${y} y ${m} m` : `${y} y`;
}
