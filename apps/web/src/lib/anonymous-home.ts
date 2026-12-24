// Only the bare landing page is independent of locale, attribution and identity.
export function anonymousHome(request: Request) {
  const url = new URL(request.url);
  return (request.method === 'GET' || request.method === 'HEAD') && url.pathname === '/' && !url.search &&
    !['Cookie', 'Authorization', 'Sec-GPC'].some(name => request.headers.has(name));
}
