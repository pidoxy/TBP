import { SystemPage } from '@/components/core/SystemPage';
export default function ServerError() {
  return <SystemPage title="Something went wrong" what="We could not show this page." safe="Nothing you saved was lost. Please try again in a moment." action={{ href: '/app', label: 'Go to patients' }} />;
}
