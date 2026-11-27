import type { CSSProperties } from 'react';
import M01 from './exports/M01';
import M02 from './exports/M02';
import M03 from './exports/M03';
import F01 from './exports/F01';
import W01 from './exports/W01';
import R01 from './exports/R01';
import tokens from './tokens.json';
import styles from './PaperReview.module.css';

export const artboards = { M01, M02, M03, F01, W01, R01 };
export type PaperScreenId = keyof typeof artboards;

/** Native Paper exports stay unchanged; tokens are scoped to this surface. */
export function PaperArtboard({ screen }: { screen: PaperScreenId }) {
  const Screen = artboards[screen];
  return <div className={styles.artboard} style={tokens as CSSProperties} data-paper-screen={screen}><Screen /></div>;
}
