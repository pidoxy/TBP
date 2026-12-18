import { useCallback, useEffect, useRef, useState } from 'react';
import { io, type Socket } from 'socket.io-client';
import { API_URL } from './api';
import type { Chat, Consultation } from './types';

export interface RoomHandlers { onChat(c: Chat): void; onConsultation(patch: Partial<Consultation>): void }
export interface Participant { userId: string; role: string }

const HIDDEN_PAUSE_MS = 60_000;        // tab hidden this long -> pause the live connection
const IDLE_PAUSE_MS = 10 * 60_000;     // nobody touched the page this long -> pause
const HEARTBEAT_MS = 60_000;           // while someone is using the page, tell the server at most once a minute

/** Live collaboration (docs/06 §3). Turns are sent over REST (reliable + idempotent); the socket delivers other
 *  participants' messages, escalation and language changes. Authentication is the session cookie — no token in the URL.
 *
 *  Cost control: an open socket keeps a server instance busy (and billed), so the connection is PAUSED when the tab is hidden
 *  or idle and resumes on the next interaction; re-joining replays recent messages, so nothing is missed. A paused room is
 *  not "offline": `paused` lets the page avoid the reconnecting banner. */
export function useRoom(consultationId: string | undefined, enabled: boolean, h: RoomHandlers) {
  const [connected, setConnected] = useState(false);
  const [paused, setPaused] = useState(false);
  const [participants, setParticipants] = useState<Participant[]>([]);     // who else is in the room (deduped by the server)
  const [typingUserIds, setTypingUserIds] = useState<string[]>([]);        // other participants currently typing
  const socketRef = useRef<Socket | null>(null);
  useEffect(() => {
    if (!consultationId || !enabled) return;
    const s: Socket = io(`${API_URL}/ws`, { path: '/socket.io/', transports: ['websocket'], withCredentials: true, reconnectionDelayMax: 5000 });
    socketRef.current = s;
    let lastActive = Date.now(); let lastBeat = 0; let hiddenTimer: ReturnType<typeof setTimeout> | undefined;
    const join = () => s.emit('join', { consultationId });
    const pause = () => { if (s.connected || s.active) { s.disconnect(); setPaused(true); } };
    const resume = () => { if (!s.connected && !s.active) { setPaused(false); s.connect(); } };
    const activity = () => {
      lastActive = Date.now();
      if (!s.connected) { resume(); return; }
      if (lastActive - lastBeat > HEARTBEAT_MS) { lastBeat = lastActive; s.emit('active'); }
    };
    const onVisibility = () => {
      clearTimeout(hiddenTimer);
      if (document.hidden) hiddenTimer = setTimeout(pause, HIDDEN_PAUSE_MS);
      else activity();
    };
    const idleCheck = setInterval(() => { if (Date.now() - lastActive > IDLE_PAUSE_MS) pause(); }, 30_000);

    s.on('connect', () => { setConnected(true); setPaused(false); join(); });
    s.on('disconnect', (reason) => {
      setConnected(false);
      if (reason === 'io server disconnect' || reason === 'io client disconnect') setPaused(true);   // idle drop or our own pause: resume on activity
    });
    s.on('message', (p: { chat: Chat }) => h.onChat(p.chat));
    s.on('response', (p: { chat: Chat }) => h.onChat(p.chat));
    s.on('joined', (p: { recentMessages: Chat[] }) => p.recentMessages.forEach(h.onChat));
    s.on('consultationUpdated', (p: Partial<Consultation>) => h.onConsultation(p));
    s.on('escalated', () => h.onConsultation({ status: 'ESCALATED' }));
    s.on('presence', (p: { participants: Participant[] }) => setParticipants(p.participants ?? []));
    s.on('typing', (p: { user: { id: string }; isTyping: boolean }) =>
      setTypingUserIds((cur) => (p.isTyping ? [...new Set([...cur, p.user.id])] : cur.filter((id) => id !== p.user.id))));
    s.on('participantLeft', (p: { user: { id: string } }) => setTypingUserIds((cur) => cur.filter((id) => id !== p.user.id)));

    const evs = ['pointerdown', 'keydown', 'touchstart', 'focus'] as const;
    evs.forEach((e) => window.addEventListener(e, activity, { passive: true }));
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      clearInterval(idleCheck); clearTimeout(hiddenTimer);
      evs.forEach((e) => window.removeEventListener(e, activity));
      document.removeEventListener('visibilitychange', onVisibility);
      socketRef.current = null; setParticipants([]); setTypingUserIds([]);
      s.removeAllListeners(); s.disconnect();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [consultationId, enabled]);
  // Tell the room this user started/stopped typing (ephemeral; no-op while paused/disconnected).
  const setTyping = useCallback((isTyping: boolean) => {
    if (consultationId) socketRef.current?.emit('typing', { consultationId, isTyping });
  }, [consultationId]);
  return { connected, paused, participants, typingUserIds, setTyping };
}
