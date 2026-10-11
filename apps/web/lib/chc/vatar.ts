/* The Vatar Games SDK (Lagos Life), with a DEMO fallback when the page is not inside the Lagos Life game player
   (opened directly on aidcare.pidoxy.com/chc, or in a pitch). In demo mode nothing is paid and nothing reaches Vatar.
   SDK docs: https://lagoslife.app/developers/docs — the script is always loaded from Vatar (it gets security fixes). */

export const SDK_URL = 'https://lagoslife.app/sdk/vatar-games-v1.js';

export interface Player { id: string; name: string; avatar: string | null }
export interface Purchase { purchaseId: string; productId: string }
export interface Board { top: { rank: number; name: string; score: number }[]; me: { rank: number | null; label: string; score: number } | null }
export type Mode = 'live' | 'test' | 'demo';

interface Sdk {
  init(): Promise<{ player: Player; session: string; mode: 'live' | 'test' }>;
  session(): Promise<{ session: string; exp: number }>;
  purchase(productId: string): Promise<Purchase>;
  purchases(): Promise<Purchase[]>;
  onPurchase(fn: (p: Purchase) => void): () => void;
  submitScore(n: number): Promise<{ best: number; accepted: boolean }>;
  leaderboard(): Promise<Board>;
  onPause(fn: () => void): () => void;
  onResume(fn: () => void): () => void;
}
declare global { interface Window { Vatar?: Sdk } }

export interface Game {
  mode: Mode;
  player: Player;
  session(): Promise<string | null>;
  purchase(productId: string): Promise<Purchase>;
  purchases(): Promise<Purchase[]>;
  onPurchase(fn: (p: Purchase) => void): void;
  submitScore(n: number): Promise<void>;
  leaderboard(): Promise<Board>;
  onPause(fn: () => void): void;
  onResume(fn: () => void): void;
}

function loadSdk(): Promise<Sdk | null> {
  if (typeof window === 'undefined' || window.self === window.top) return Promise.resolve(null);   // not framed: demo
  if (window.Vatar) return Promise.resolve(window.Vatar);
  return new Promise((resolve) => {
    const s = document.createElement('script');
    s.src = SDK_URL; s.async = true;
    s.onload = () => resolve(window.Vatar ?? null);
    s.onerror = () => resolve(null);
    document.head.appendChild(s);
  });
}

const DEMO_BEST = 'chc_demo_best';
const read = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };
const write = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } };

function demo(): Game {
  return {
    mode: 'demo',
    player: { id: 'demo', name: 'Guest', avatar: null },
    session: async () => null,
    purchase: async (productId) => ({ purchaseId: `demo-${Date.now()}`, productId }),
    purchases: async () => [],
    onPurchase: () => {},
    submitScore: async (n) => { if (n > Number(read(DEMO_BEST) ?? 0)) write(DEMO_BEST, String(n)); },
    leaderboard: async () => {
      const best = Number(read(DEMO_BEST) ?? 0);
      return { top: [{ rank: 1, name: 'Demo player', score: Math.max(best, 1450) }, { rank: 2, name: 'Guest', score: best }], me: { rank: 2, label: '#2', score: best } };
    },
    onPause: () => {}, onResume: () => {},
  };
}

/** Connects to Lagos Life when framed by it; otherwise (or if the player does not answer in 10 s) runs the demo. */
export async function connect(): Promise<Game> {
  const sdk = await loadSdk();
  if (!sdk) return demo();
  try {
    const { player, mode } = await sdk.init();
    return {
      mode, player,
      session: async () => (await sdk.session()).session,
      purchase: (id) => sdk.purchase(id),
      purchases: () => sdk.purchases(),
      onPurchase: (fn) => { sdk.onPurchase(fn); },
      submitScore: async (n) => { await sdk.submitScore(n).catch(() => {}); },   // one score per 20 s counts; later ones are dropped
      leaderboard: () => sdk.leaderboard(),
      onPause: (fn) => { sdk.onPause(fn); },
      onResume: (fn) => { sdk.onResume(fn); },
    };
  } catch {
    return demo();
  }
}
