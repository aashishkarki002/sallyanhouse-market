import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { Analytics } from '@vercel/analytics/next';
import { SITE_URL } from '@/lib/site';

export const metadata: Metadata = {
  title: 'Sallyan House Courtyard',
  description: 'Stall planner for the Sallyan House courtyard and hallway.',
  ...(SITE_URL ? { metadataBase: new URL(SITE_URL) } : {}),
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body
        style={{
          margin: 0,
          background: '#f5f5f7',
          fontFamily: '-apple-system, BlinkMacSystemFont, "SF Pro Text", "Helvetica Neue", system-ui, sans-serif',
        }}
      >
        {children}
        <Analytics />
      </body>
    </html>
  );
}
