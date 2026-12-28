import { signalConfig } from './signal-config';

const googleTag = 'https://www.googletagmanager.com';
const ads = [
  'https://www.google.com',
  'https://www.googleadservices.com',
  'https://googleads.g.doubleclick.net',
  'https://stats.g.doubleclick.net',
];
const analytics = ['https://www.google-analytics.com', 'https://region1.google-analytics.com'];

function httpsOrigin(value: string | undefined) {
  if (!value) return [];
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password ? [url.origin] : [];
  } catch { return []; }
}

// Exact Solid hydration bootstrap, not a hash of arbitrary rendered HTML.
export const hydrationHash = "sha256-VmEf2BGdqVUwcvyhTyarJo/bY7DNqS2+T2sz4IO/kbw=";

export function contentSecurityPolicy(nonce: string | undefined) {
  const script = nonce ? "'nonce-" + nonce + "'" : `'${hydrationHash}'`;
  const auth = httpsOrigin(process.env.SYLPHX_AUTH_URL);
  const money = httpsOrigin(process.env.ANYMD_MONEY_TEST_URL);
  const signal = signalConfig();
  const connect = [...new Set(["'self'", 'https://api.sylphx.com', ...(signal ? [signal.baseUrl] : []), ...auth, ...money, googleTag, ...analytics, ...ads])];
  return [
    "default-src 'none'", "base-uri 'none'", "object-src 'none'", "frame-ancestors 'none'",
    // Only the SSR nonce or pinned bootstrap and known script origins can execute JavaScript.
    // WebAssembly is used by the first-party Studio, not by inline scripts.
    "script-src 'self' " + script + " 'wasm-unsafe-eval' " + googleTag,
    "script-src-attr 'none'",
    // Solid/UI and Vite use inline styles (not scripts) for runtime presentation.
    "style-src 'self' 'unsafe-inline'", "font-src 'self'",
    "img-src 'self' data: blob: " + [googleTag, ...analytics, ...ads].join(' '),
    "media-src 'self' blob:", "worker-src 'self'", "manifest-src 'self'",
    'connect-src ' + connect.join(' '),
    "frame-src " + googleTag, "form-action 'self'" + (auth.length ? " " + auth.join(" ") : ""),
  ].join('; ');
}
