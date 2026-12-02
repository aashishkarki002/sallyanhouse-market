/**
 * The public address of the site, e.g. https://courtyard.example.com
 *
 * Set NEXT_PUBLIC_SITE_URL in the environment (Vercel → Settings → Environment
 * Variables). It is inlined at build time, so redeploy after changing it.
 * On Vercel, the production domain is used when it is not set; locally, links
 * fall back to whatever origin the page was opened on.
 */
const clean = (u?: string) => (u ? u.trim().replace(/\/+$/, '') : '');

export const SITE_URL =
  clean(process.env.NEXT_PUBLIC_SITE_URL) ||
  (process.env.NEXT_PUBLIC_VERCEL_PROJECT_PRODUCTION_URL
    ? `https://${clean(process.env.NEXT_PUBLIC_VERCEL_PROJECT_PRODUCTION_URL)}`
    : '');

/** Absolute URL for a path, using SITE_URL, else the current origin in the browser. */
export function absoluteUrl(path: string): string {
  const base = SITE_URL || (typeof window !== 'undefined' ? window.location.origin : '');
  return `${base}${path.startsWith('/') ? path : `/${path}`}`;
}
