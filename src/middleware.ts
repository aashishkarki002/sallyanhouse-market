import { NextResponse, type NextRequest } from 'next/server';

/**
 * Password-protects the admin planner and its API with HTTP Basic auth.
 * Vendor pages (/stall/<token>) stay public.
 *
 *   ADMIN_USER      defaults to "admin"
 *   ADMIN_PASSWORD  required in production; without it the admin routes refuse
 *                   to serve rather than leave the layout writable by anyone.
 *                   In local development an unset password means no prompt.
 */
export const config = {
  matcher: ['/', '/courtyard/:path*', '/api/courtyard/:path*'],
};

function safeEqual(a: string, b: string) {
  let diff = a.length ^ b.length;
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  }
  return diff === 0;
}

export function middleware(req: NextRequest) {
  const password = process.env.ADMIN_PASSWORD;
  const user = process.env.ADMIN_USER || 'admin';

  if (!password) {
    if (process.env.NODE_ENV !== 'production') return NextResponse.next();
    return new NextResponse('Admin is disabled: set ADMIN_PASSWORD in the environment.', { status: 503 });
  }

  const header = req.headers.get('authorization') ?? '';
  if (header.startsWith('Basic ')) {
    try {
      const [u, ...rest] = atob(header.slice(6)).split(':');
      if (safeEqual(u, user) && safeEqual(rest.join(':'), password)) return NextResponse.next();
    } catch {
      // malformed header: fall through to the challenge
    }
  }
  return new NextResponse('Authentication required.', {
    status: 401,
    headers: { 'WWW-Authenticate': 'Basic realm="Courtyard planner", charset="UTF-8"' },
  });
}
