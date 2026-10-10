const KEY = 'aid_autoplay';
/** Per-device preference for reading new results aloud. Off unless the person turns it on. */
export const readAutoplay = () => { try { return localStorage.getItem(KEY) === '1'; } catch { return false; } };
export const writeAutoplay = (on: boolean) => { try { localStorage.setItem(KEY, on ? '1' : '0'); } catch { /* private mode */ } };
