import { anonymousDocument } from '@sylphx/solid-web/http';

// Only the bare landing page is independent of locale, attribution and identity.
export const publicPaths = new Set(['/']);
export function anonymousHome(request: Request) {
  return anonymousDocument(request, publicPaths);
}
