import { gpcDiscovery } from '@sylphx/solid-web/consent';
import { applyDocumentCache } from '@sylphx/solid-web/http';
import { hydrationHash } from './lib/content-security-policy';
import { publicPaths } from './lib/anonymous-home';
import { createMiddleware } from '@solidjs/start/middleware';
import { proPricingTarget } from './lib/funnel';
import { isCanonicalHost, noindexTag } from './lib/indexing';
import { isSignInPath, signInAlias } from './lib/sign-in-flow';
import { safeNext } from './lib/safe-next';
import { legacyRedirect } from './lib/legacy-redirect';
import { guideAliasTarget } from './lib/doc-paths';

export default createMiddleware({ onRequest({ request, response }) {
  response.headers.set('X-Content-Type-Options', 'nosniff');
  response.headers.set('X-Frame-Options', 'DENY');
  response.headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  if (!isCanonicalHost(request.headers)) response.headers.set('X-Robots-Tag', noindexTag);
  // Keep auth and payment proof URLs out of outbound referrers.
  const url = new URL(request.url);
  const discovery = gpcDiscovery(request, '2026-12-28');
  if (discovery) return discovery;
  if (request.method === 'GET' || request.method === 'HEAD') {
    if (/^\/terms\/?$/.test(url.pathname)) return new Response(null, { status: 308, headers: { Location: '/legal/terms' } });
    if (/^\/pro\/?$/.test(url.pathname)) return new Response(null, { status: 308, headers: { Location: proPricingTarget(url.search) } });
    const legacy = legacyRedirect(url);
    if (legacy === false) return new Response(null, { status: 400 });
    if (legacy) return new Response(null, { status: 301, headers: { Location: legacy } });
    const guide = guideAliasTarget(url.pathname);
    if (guide) return new Response(null, { status: 308, headers: { Location: guide + url.search } });
  }
  const path = url.pathname.replace(/\/+$/, '');
  if (isSignInPath(path) || ['/recover', '/pro/thanks'].includes(path)) response.headers.set('Referrer-Policy', 'strict-origin');
  if ((request.method === 'GET' || request.method === 'HEAD') && signInAlias(path)) {
    const next = url.searchParams.get('next');
    const query = next ? '?' + new URLSearchParams({ next: safeNext(next) }) : '';
    return new Response(null, { status: 308, headers: { Location: '/sign-in' + query, 'Cache-Control': 'private, no-store' } });
  }
  if (isSignInPath(path) || ['/cli-auth', '/pro/thanks'].includes(path)) response.headers.set('Cache-Control', 'private, no-store');
}, onBeforeResponse({ request, response }, { body }) {
  if (new URL(request.url).pathname !== "/") {
    if (response.headers.get("Content-Type")?.startsWith("text/html")) response.headers.set("Cache-Control", "private, no-store");
    return;
  }
  const { headers, status } = response;
  applyDocumentCache(request, { headers, status: status ?? 200 }, body, {
    publicPaths, scriptHash: hydrationHash, sharedSeconds: import.meta.env.PROD ? 60 : 0,
  });
} });
