import Link from 'next/link';
import { capsCls, FocusPage } from './FocusPage';

/** Every system page says what happened, what is safe, and gives one next action, with the emergency line. */
export function SystemPage({ title, what, safe, action }: { title: string; what: string; safe?: string; action: { href: string; label: string } }) {
  return (
    <FocusPage title={title} mark="orb" text={<>{what}{safe ? ` ${safe}` : ''}</>} small="Decision support only, not a diagnosis. In an emergency, go to the nearest health facility.">
      <Link href={action.href} className={capsCls}>{action.label}</Link>
    </FocusPage>
  );
}
