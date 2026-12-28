import { robotsResponse } from '@sylphx/solid-web/crawl';
import type { APIEvent } from '@solidjs/start/server';
import { canonicalHostname, isCanonicalHost } from '@/lib/indexing';

export function GET({request}: APIEvent) {
  return robotsResponse(isCanonicalHost(request.headers)
    ? { rules: [{ userAgent: '*', allow: '/' }], sitemap: `https://${canonicalHostname}/sitemap.xml` }
    : { rules: [{ userAgent: '*', disallow: '/' }] },
    { headers: { 'Cache-Control': 'no-store' } });
}
