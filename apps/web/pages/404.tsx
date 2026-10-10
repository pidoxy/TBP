import { SystemPage } from '@/components/core/SystemPage';
export default function NotFound() {
  return <SystemPage title="Page not found" what="The link may be old." safe="Your patients and visits are safe." action={{ href: '/app', label: 'Go to patients' }} />;
}
