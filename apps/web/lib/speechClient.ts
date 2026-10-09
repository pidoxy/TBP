import { postBlob } from './api';
import { SpeechController } from './speech';

let controller: SpeechController | null = null;
/** One controller per page load; created lazily because it needs `Audio` (browser only). */
export function speech(): SpeechController {
  controller ??= new SpeechController((messageId) => postBlob(`/messages/${messageId}/speech`), (url) => { const a = new Audio(url); a.loop = false; a.autoplay = false; return a as unknown as import('./speech').AudioLike; });
  return controller;
}
