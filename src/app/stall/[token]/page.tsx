import { notFound } from 'next/navigation';
import StallView from './StallView';
import { loadByVendorToken } from '@/lib/courtyard/store';
import '../../courtyard-labels.css';

export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const found = await loadByVendorToken(token).catch(() => null);
  const name = found?.layout.vendors[found.vendorIndex]?.name;
  return {
    title: name ? `${name} — stall location` : 'Stall location',
    description: 'Where your stall sits in the Sallyan House courtyard and hallway.',
    robots: { index: false, follow: false },
  };
}

export default async function StallPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const found = await loadByVendorToken(token).catch(() => null);
  if (!found) notFound();
  return <StallView layout={found.layout} vendorIndex={found.vendorIndex} />;
}
