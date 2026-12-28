import { gpcWellKnownJson } from '@sylphx/solid-web/consent';
import { anonymousHome } from './lib/anonymous-home';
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
  // SSR carries Sec-GPC into the browser even when the navigator API is absent.
  response.headers.append('Vary', 'Sec-GPC');
  response.headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  if (!isCanonicalHost(request.headers)) response.headers.set('X-Robots-Tag', noindexTag);
  // Keep auth and payment proof URLs out of outbound referrers.
  const url = new URL(request.url);
  if (request.method === 'GET' || request.method === 'HEAD') {
    if (url.pathname === '/.well-known/gpc.json') return new Response(request.method === 'HEAD' ? null :
      JSON.stringify(gpcWellKnownJson('2026-12-28')), { headers: { 'Content-Type': 'application/json' } });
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
  if (new URL(request.url).pathname !== '/') return;
  const { headers, status } = response;
  headers.append('Vary', 'Cookie');
  headers.append('Vary', 'Authorization');
  if (headers.has('Cache-Control')) return;
  const policy = headers.get('Content-Security-Policy');
  // Decide after SSR, never sharing a cookie, a redirect or an error document.
  const share = import.meta.env.PROD && anonymousHome(request) && (status ?? 200) === 200 &&
    typeof body === 'string' && headers.get('Content-Type')?.startsWith('text/html') &&
    policy?.includes("'sha256-") &&
    !policy.includes("'nonce-") &&
    headers.get('Vary')?.split(',').every(name => /^(Cookie|Authorization|Sec-GPC|Accept-Encoding)$/i.test(name.trim())) &&
    !headers.has('Set-Cookie') && !headers.has('Location') && !headers.has('X-Robots-Tag');
  headers.set('Cache-Control', share ? 'public, max-age=0, s-maxage=60' : 'private, no-store');
} });
