import { anonymousHome } from './lib/anonymous-home';
import { randomBytes } from 'node:crypto';
import { contentSecurityPolicy } from './lib/content-security-policy';
import { resolveEffectiveConsent } from '@sylphx/sdk/signal';
import { getRequestEvent } from 'solid-js/web';
import { createHandler, StartServer } from '@solidjs/start/server';
import { googleAdsConfig } from './lib/google-ads';
import { localeFromPath } from './lib/marketing-locale';
import { signalConfig } from './lib/signal-config';

export default createHandler(() => <StartServer document={({ assets, children, scripts }) => {
  const key = process.env.ANYMD_OBS_PUBLISHABLE_KEY;
  const release = process.env.ANYMD_OBS_RELEASE;
  const url = process.env.ANYMD_OBS_CAPTURE_URL;
  const request = getRequestEvent()?.request;
  const locale = localeFromPath(request ? new URL(request.url).pathname : '/');
  const gpc = resolveEffectiveConsent({storedChoice:'granted'}, request?.headers).analytics_storage === 'denied';
  const ads = googleAdsConfig(process.env.ANYMD_GOOGLE_ADS_ID, process.env.ANYMD_GOOGLE_ADS_PURCHASE_LABEL);
  const signal = signalConfig();
  return <html lang={locale} data-signal-gpc={gpc ? '1' : undefined}
    data-signal-api-origin={signal?.baseUrl} data-signal-publishable-key={signal?.apiKey}
    data-google-ads-id={ads?.googleAdsId} data-google-ads-purchase-label={ads?.googleAdsPurchaseLabel}>
    <head>
      <meta charset="utf-8" />
      <meta name="viewport" content="width=device-width, initial-scale=1" />
      <meta name="theme-color" content="#C3F53C" />
      <link rel="manifest" href="/manifest.webmanifest" />
      <link rel="apple-touch-icon" href="/apple-touch-icon-180.png" />
      <link rel="icon" href="/favicon.svg" />
      {key && release && url && <script src="/obs.js" data-capture-url={url} data-publishable-key={key} data-release={release} />}
      {assets}
    </head>
    <body><div id="app">{children}</div>{scripts}</body>
  </html>;
}} />, async (event) => {
  const share = anonymousHome(event.request);
  // Resolve the lazy route before SSR: a cold Suspense boundary would emit
  // a second inline script not covered by the static hydration CSP.
  if (share) await event.routes.find(route => route.path === '/')?.component.preload();
  const nonce = share ? undefined : randomBytes(16).toString('base64');
  // The Vite development client needs a WebSocket and injected styles. Test
  // and serve the actual enforced policy from the production build.
  if (import.meta.env.PROD) event.response.headers.set('Content-Security-Policy', contentSecurityPolicy(nonce));
  return { mode: 'async', nonce };
});
