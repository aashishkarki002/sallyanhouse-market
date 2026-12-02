import { NextResponse } from 'next/server';
import { loadLayout, saveLayout, vendorTokens } from '@/lib/courtyard/store';
import type { Layout } from '@/lib/courtyard/types';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const key = new URL(req.url).searchParams.get('key') ?? undefined;
  try {
    const [layout, tokens] = await Promise.all([loadLayout(key), vendorTokens(key)]);
    return NextResponse.json({ layout, tokens });
  } catch (err) {
    return NextResponse.json({ error: (err as Error).message }, { status: 500 });
  }
}

export async function PUT(req: Request) {
  // Protected by src/middleware.ts (ADMIN_PASSWORD).
  try {
    const body = (await req.json()) as { layout?: Layout; key?: string };
    if (!body?.layout?.court || !body.layout.hall || !Array.isArray(body.layout.units)) {
      return NextResponse.json({ error: 'Malformed layout' }, { status: 400 });
    }
    const { layout, tokens } = await saveLayout(body.layout, body.key);
    return NextResponse.json({ layout, tokens });
  } catch (err) {
    return NextResponse.json({ error: (err as Error).message }, { status: 500 });
  }
}
