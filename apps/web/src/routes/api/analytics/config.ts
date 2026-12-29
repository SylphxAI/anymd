import type { APIEvent } from '@solidjs/start/server';
import { consentKey } from '@/lib/consent';

export function GET({ request }: APIEvent) {
  const { headers } = request;
  const country = headers.get('CF-IPCountry');
  const choices = (headers.get('Cookie') ?? '').split(';').map(value => value.trim())
    .filter(value => value.startsWith(consentKey + '='));
  // Cookies may veto measurement but cannot grant it on behalf of this browser.
  const rejected = choices.length > 1 || choices.some(value => !['analytics', 'all'].includes(value.slice(consentKey.length + 1)));
  return Response.json({
    gpc: headers.has('Sec-GPC'), rejected,
    region: country && /^[A-Z]{2}$/.test(country) ? country : null,
  }, { headers: { 'Cache-Control': 'private, no-store' } });
}
