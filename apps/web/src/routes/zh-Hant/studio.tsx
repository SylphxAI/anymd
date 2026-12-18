import type { APIEvent } from '@solidjs/start/server';

export function GET({ request }: APIEvent) {
  return new Response(null, {
    status: 308, headers: { Location: '/zh-TW/studio' + new URL(request.url).search },
  });
}

export const HEAD = GET;
