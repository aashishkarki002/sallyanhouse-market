'use client';

import dynamic from 'next/dynamic';
import type { Layout } from '@/lib/courtyard/types';

const VendorView = dynamic(() => import('@/components/courtyard/VendorView'), {
  ssr: false,
  loading: () => (
    <div style={{
      position: 'fixed', inset: 0, display: 'grid', placeItems: 'center',
      background: '#f5f5f7', color: '#86868b', fontSize: 13,
      fontFamily: '-apple-system, BlinkMacSystemFont, "SF Pro Text", "Helvetica Neue", system-ui, sans-serif',
    }}>
      Loading your stall…
    </div>
  ),
});

export default function StallView({ layout, vendorIndex }: { layout: Layout; vendorIndex: number }) {
  return <VendorView layout={layout} vendorIndex={vendorIndex} />;
}
