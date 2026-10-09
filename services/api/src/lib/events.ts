/** Bridge between REST/jobs and the realtime layer, so services never import socket.io directly. */
export interface Events {
  emitToOrg(orgId: string, event: string, payload: unknown): void;
  emitToRoom(consultationId: string, event: string, payload: unknown): void;
  emitToClinicians(orgId: string, event: string, payload: unknown): void;
  disconnectUser(userId: string): void;
  setSink(s: Sink): void;
}
export interface Sink {
  org(orgId: string, event: string, payload: unknown): void;
  room(consultationId: string, event: string, payload: unknown): void;
  clinicians(orgId: string, event: string, payload: unknown): void;
  disconnectUser(userId: string): void;
}
export function makeEvents(): Events {
  let sink: Sink | null = null;
  return {
    setSink(s) { sink = s; },
    emitToOrg: (o, e, p) => sink?.org(o, e, p),
    emitToRoom: (c, e, p) => sink?.room(c, e, p),
    emitToClinicians: (o, e, p) => sink?.clinicians(o, e, p),
    disconnectUser: (u) => sink?.disconnectUser(u),
  };
}
