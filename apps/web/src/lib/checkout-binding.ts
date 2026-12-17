import { bindCheckoutAttribution, type SignalAttribution } from '@sylphx/sdk/signal';
import { measurementId } from './analytics';
import { canonicalOrigin } from './app-origin';
import { consentKey, savedSignalChoice } from './consent';
import { signalConfig } from './signal-config';

// A browser may reduce permission but cannot override missing or duplicate cookies.
export function checkoutChoice(request: Request) {
  const prefix = consentKey + '=';
  const choices = (request.headers.get('cookie') ?? '').split(';').map(v => v.trim()).filter(v => v.startsWith(prefix));
  return choices.length === 1 ? savedSignalChoice(choices[0].slice(prefix.length)) : undefined;
}

export async function bindAtCheckout(request: Request, checkoutSessionId: string, data: Record<string, unknown>, send = fetch) {
  const config = signalConfig();
  if (!config || !/^chk-[a-f0-9]{24}$/.test(checkoutSessionId)) return;
  const choice = checkoutChoice(request);
  const storedChoice = data.analyticsGranted !== true || !choice ? 'denied' :
    choice === 'granted' && data.adsGranted !== true ? 'analytics_only' : choice;
  try {
    await bindCheckoutAttribution({checkoutSessionId}, {
      ...config, headers:request.headers, privacy:{storedChoice}, fetch:send,
      gaMeasurementId:measurementId, pageLocation:new URL('/pricing', canonicalOrigin),
      attribution:data.attribution as SignalAttribution | undefined, signal:AbortSignal.timeout(750),
    });
  } catch { /* Optional binding failure must never block the hosted redirect. */ }
}
