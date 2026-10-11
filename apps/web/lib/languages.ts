import type { LanguageSetting } from './types';

/** "Mixed (auto)" is switched off for now (owner, 2026-10-11). Set NEXT_PUBLIC_ENABLE_MIXED_LANGUAGE=true (and the API's
 *  ENABLE_MIXED_LANGUAGE=true) to offer it again. A consultation already set to MIXED still shows it so it can be read and changed. */
export const MIXED_ENABLED = process.env.NEXT_PUBLIC_ENABLE_MIXED_LANGUAGE === 'true';

const SINGLE: LanguageSetting[] = ['EN', 'PCM', 'HA', 'YO', 'IG'];

export function languageOptions(current?: LanguageSetting): LanguageSetting[] {
  return MIXED_ENABLED || current === 'MIXED' ? [...SINGLE, 'MIXED'] : SINGLE;
}
