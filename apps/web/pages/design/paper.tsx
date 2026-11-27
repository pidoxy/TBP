import Head from 'next/head';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { PaperArtboard, artboards, type PaperScreenId } from '@/components/paper/PaperArtboard';
import manifest from '@/components/paper/manifest.json';
import styles from '@/components/paper/PaperReview.module.css';

export default function PaperDesignReview() {
  const router = useRouter();
  const requested = typeof router.query.screen === 'string' ? router.query.screen : 'M01';
  const screen = Object.prototype.hasOwnProperty.call(artboards, requested) ? requested as PaperScreenId : 'M01';
  const current = manifest.find(item => item.id === screen)!;
  return <div className={styles.review}>
    <Head><title>{`${current.title} · AidCare Paper designs`}</title><meta name="robots" content="noindex,nofollow" /></Head>
    <header className={styles.toolbar}>
      <div><h1 className={styles.title}>AidCare · Paper designs</h1><p className={styles.subtitle}>6 original boards · Imported 13 October 2026</p></div>
      <div className={styles.control}>
        <label htmlFor="paper-screen">Board</label>
        <select className={styles.select} id="paper-screen" value={screen} onChange={e => void router.push({ pathname: '/design/paper', query: { screen: e.target.value } }, undefined, { shallow: true })}>
          {manifest.map(item => <option key={item.id} value={item.id}>{item.id} · {item.title}</option>)}
        </select>
        <a className={styles.link} href={current.source} target="_blank" rel="noreferrer">View in Paper ↗</a>
      </div>
    </header>
    <nav className={styles.navigation} aria-label="Imported boards">
      {manifest.map(item => <Link key={item.id} href={{ pathname: '/design/paper', query: { screen: item.id } }} shallow aria-current={screen === item.id ? 'page' : undefined} className={`${styles.link} ${screen === item.id ? styles.active : ''}`}>{item.id} · {item.title}</Link>)}
    </nav>
    <p className={styles.note}>{current.width} px original artboard · Static design reference with synthetic examples. Controls inside the board are artwork. M04 patient record is empty in Paper; the other screen pages are unfinished.</p>
    <main className={styles.viewport} aria-label={current.title}><div className={styles.canvas}><PaperArtboard screen={screen} /></div></main>
  </div>;
}
