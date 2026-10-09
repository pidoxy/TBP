import { en, type StringKey } from './strings.en';

export type TFn = (key: StringKey, vars?: Record<string, string | number>) => string;

/** English-only for now; WP-35 swaps the catalogue per language without touching call sites. */
export function makeT(catalogue: Record<string, string> = en): TFn {
  return (key, vars) => {
    let s = catalogue[key] ?? en[key] ?? key;
    if (vars) for (const [k, v] of Object.entries(vars)) s = s.replaceAll(`{${k}}`, String(v));
    return s;
  };
}
export const t: TFn = makeT();
export const useT = (): TFn => t;
