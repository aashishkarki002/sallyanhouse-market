'use client';

import dynamic from 'next/dynamic';
import { useCallback, useState } from 'react';
import type { Layout } from '@/lib/courtyard/types';
import { absoluteUrl } from '@/lib/site';

/**
 * Three.js touches window/document at import time, so the planner must not be
 * server-rendered. This is the one place that needs to know that.
 */
const CourtyardPlanner = dynamic(
  () => import('@/components/courtyard/CourtyardPlanner'),
  { ssr: false, loading: () => <Loading /> },
);

function Loading() {
  return (
    <div style={{
      position: 'fixed', inset: 0, display: 'grid', placeItems: 'center',
      background: '#f5f5f7', color: '#86868b', fontSize: 13,
      fontFamily: '-apple-system, BlinkMacSystemFont, "SF Pro Text", "Helvetica Neue", system-ui, sans-serif',
    }}>
      Loading the courtyard…
    </div>
  );
}

export default function CourtyardAdmin({
  initialLayout, initialTokens,
}: { initialLayout: Layout; initialTokens: string[] }) {
  const [tokens, setTokens] = useState(initialTokens);

  const onSave = useCallback(async (layout: Layout) => {
    const res = await fetch('/api/courtyard/layout', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ layout }),
    });
    if (!res.ok) return false;
    const data = (await res.json()) as { tokens?: string[] };
    if (data.tokens) setTokens(data.tokens);
    return true;
  }, []);

  const vendorLinkFor = useCallback(
    (i: number) => {
      const t = tokens[i];
      return t ? absoluteUrl(`/stall/${t}`) : 'Save the layout first to mint this vendor a link.';
    },
    [tokens],
  );

  return (
    <CourtyardPlanner
      initialLayout={initialLayout}
      onSave={onSave}
      vendorLinkFor={vendorLinkFor}
    />
  );
}
