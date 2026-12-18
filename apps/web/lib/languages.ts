import type { LanguageSetting } from './types';

/** English-only for now (CHW pilot): the triage flow runs in English and the language picker is hidden.
 *  Set NEXT_PUBLIC_ALL_LANGUAGES=true to offer the Nigerian languages again, and NEXT_PUBLIC_ENABLE_MIXED_LANGUAGE=true
 *  (with the API's ENABLE_MIXED_LANGUAGE=true) to add "Mixed (auto)". A consultation already set to another language
 *  still shows and can keep that language, so older cases stay readable. */
export const ALL_LANGUAGES = process.env.NEXT_PUBLIC_ALL_LANGUAGES === 'true';
export const MIXED_ENABLED = process.env.NEXT_PUBLIC_ENABLE_MIXED_LANGUAGE === 'true';

const SINGLE: LanguageSetting[] = ['EN', 'PCM', 'HA', 'YO', 'IG'];

export function languageOptions(current?: LanguageSetting): LanguageSetting[] {
  const base: LanguageSetting[] = ALL_LANGUAGES ? SINGLE : ['EN'];
  const withMixed: LanguageSetting[] = MIXED_ENABLED || current === 'MIXED' ? [...base, 'MIXED'] : base;
  // Keep an already-set language visible so an existing consultation stays readable and changeable.
  return current && !withMixed.includes(current) ? [...withMixed, current] : withMixed;
}
