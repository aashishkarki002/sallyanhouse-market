import type { MetadataRoute } from 'next';

/** Nothing here is meant for search engines: the planner is private, stall links are personal. */
export default function robots(): MetadataRoute.Robots {
  return { rules: { userAgent: '*', disallow: '/' } };
}
