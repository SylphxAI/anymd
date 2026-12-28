// Only the bare landing page is independent of locale, attribution and identity.
export const publicPaths = new Set(['/']);
// Rendering is independent of cookie and GPC. Cache eligibility is stricter.
export function staticHome(request: Request) {
  const url = new URL(request.url);
  return ['GET', 'HEAD'].includes(request.method) && !url.search && publicPaths.has(url.pathname)
    && !request.headers.has('Authorization') && !request.headers.has('Proxy-Authorization');
}
