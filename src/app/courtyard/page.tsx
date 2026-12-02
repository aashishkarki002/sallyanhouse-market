import CourtyardAdmin from './CourtyardAdmin';
import { loadLayout, vendorTokens } from '@/lib/courtyard/store';
import { seedLayout } from '@/lib/courtyard/seed';
import '../courtyard-labels.css';

export const dynamic = 'force-dynamic';

export default async function CourtyardPage() {
  let layout = seedLayout();
  let tokens: string[] = [];
  try {
    const stored = await loadLayout();
    if (stored.units.length || stored.vendors.length) {
      layout = stored;
      tokens = await vendorTokens();
    }
  } catch {
    // no database configured yet: fall back to the seeded arrangement
  }
  return <CourtyardAdmin initialLayout={layout} initialTokens={tokens} />;
}
