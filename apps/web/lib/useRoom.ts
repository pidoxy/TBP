import { useEffect, useState } from 'react';
import { io, type Socket } from 'socket.io-client';
import { API_URL } from './api';
import type { Chat, Consultation } from './types';

export interface RoomHandlers { onChat(c: Chat): void; onConsultation(patch: Partial<Consultation>): void }

/** Live collaboration (docs/06 §3). Turns are sent over REST (reliable + idempotent); the socket delivers other
 *  participants' messages, escalation and language changes. Authentication is the session cookie — no token in the URL. */
export function useRoom(consultationId: string | undefined, enabled: boolean, h: RoomHandlers) {
  const [connected, setConnected] = useState(false);
  useEffect(() => {
    if (!consultationId || !enabled) return;
    const s: Socket = io(`${API_URL}/ws`, { path: '/socket.io/', transports: ['websocket'], withCredentials: true, reconnectionDelayMax: 5000 });
    const join = () => s.emit('join', { consultationId });
    s.on('connect', () => { setConnected(true); join(); });
    s.on('disconnect', () => setConnected(false));
    s.on('message', (p: { chat: Chat }) => h.onChat(p.chat));
    s.on('response', (p: { chat: Chat }) => h.onChat(p.chat));
    s.on('joined', (p: { recentMessages: Chat[] }) => p.recentMessages.forEach(h.onChat));
    s.on('consultationUpdated', (p: Partial<Consultation>) => h.onConsultation(p));
    s.on('escalated', () => h.onConsultation({ status: 'ESCALATED' }));
    return () => { s.removeAllListeners(); s.disconnect(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [consultationId, enabled]);
  return { connected };
}
