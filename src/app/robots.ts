import { MetadataRoute } from 'next';
import { headers } from 'next/headers';
import { absoluteUrl, isCanonicalHost } from '@/lib/seo';

// Dynamic because the rules depend on which host is being asked. Cheap: robots
// .txt is fetched rarely, and a stale static copy is what caused the problem
// this route now guards against.
export const dynamic = 'force-dynamic';

export default async function robots(): Promise<MetadataRoute.Robots> {
  const host = (await headers()).get('host');

  // Only the canonical host is crawlable. Every other host serving this app —
  // the pre-launch *.vercel.app deploy, and any staging copy standing up on
  // another Vercel account during the migration — publishes canonical tags
  // pointing at 7ohyea.ca while being reachable at its own address. Google
  // treats that as a duplicate of the real site and splits ranking across both.
  //
  // This is the reason it matters here specifically: the storefront now
  // server-renders (a product page is ~53 KB of real HTML, not an empty shell),
  // so a staging copy is fully indexable in a way it wasn't before.
  if (!isCanonicalHost(host)) {
    return { rules: [{ userAgent: '*', disallow: '/' }] };
  }

  return {
    rules: [
      {
        userAgent: '*',
        allow: '/',
        disallow: ['/admin', '/api/', '/account', '/cart', '/checkout'],
      },
    ],
    // Through absoluteUrl rather than a literal, so this can't drift from the
    // domain the rest of the metadata uses.
    sitemap: absoluteUrl('/sitemap.xml'),
  };
}
