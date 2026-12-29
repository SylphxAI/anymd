import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { confirmExposure, decideOffer, growthClient, type OfferArm, type LiveOpsConfig } from './growth-offer';
import { isCurrency, type Currency } from './catalog';
import { checkoutAnalyticsAllowed } from './signal-server';

export const offerPinCookieName = 'anymd_offer_v1';
export const offerPinTtlSeconds = 7 * 24 * 60 * 60;
export type PinnedOffer = {
  seed: string;
  expiry: number;
  subjectId: string;
  manifestVersion: number;
  arm: OfferArm;
  currency: Currency;
};

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);
const PIN_PATTERN = /^([a-f0-9]{32})\.([0-9]{10})\.([1-9]\d{0,8})\.(control|value_proof|holdout)\.([A-Z]{3})\.([A-Za-z0-9_-]{43})$/;

export function liveOpsConfig(env: Record<string, string | undefined> = process.env): LiveOpsConfig | null {
  const serverKey = env.GROWTH_LIVEOPS_SERVER_KEY?.trim();
  const signingSalt = env.GROWTH_LIVEOPS_SIGNING_SALT?.trim();
  if (!serverKey || !signingSalt) return null;
  const rawBase = env.GROWTH_LIVEOPS_BASE_URL?.trim() || 'https://growth.sylphx.com';
  try {
    const parsed = new URL(rawBase);
    const allowedProtocol = parsed.protocol === 'https:' || (parsed.protocol === 'http:' && LOCAL_HOSTS.has(parsed.hostname));
    if (!allowedProtocol) return null;
    return { baseUrl: parsed.origin, serverKey, signingSalt };
  } catch {
    return null;
  }
}

function pinMac(signingSalt: string, payload: string): string {
  return createHmac('sha256', signingSalt).update(JSON.stringify(['anymd.liveops.pin.v3', payload])).digest('base64url');
}

export function subjectFromSeed(seed: string): string {
  return createHash('sha256').update('anymd.liveops.v1|' + seed).digest('hex');
}

function isSecureRequest(request: Request): boolean {
  try {
    const url = new URL(request.url);
    return url.protocol === 'https:' || request.headers.get('x-forwarded-proto') === 'https';
  } catch {
    return true;
  }
}

export function formatOfferPinCookie(
  request: Request,
  signingSalt: string,
  pin: { seed: string; expiry: number; manifestVersion: number; arm: OfferArm; currency: Currency },
  nowSec = Math.floor(Date.now() / 1000),
): string {
  const payload = [pin.seed, String(pin.expiry), String(pin.manifestVersion), pin.arm, pin.currency].join('.');
  const maxAge = Math.max(1, Math.min(offerPinTtlSeconds, pin.expiry - nowSec));
  return offerPinCookieName + '=' + payload + '.' + pinMac(signingSalt, payload)
    + '; Path=/; Max-Age=' + String(maxAge) + '; HttpOnly; SameSite=Lax' + (isSecureRequest(request) ? '; Secure' : '');
}

export function clearOfferPinCookie(request: Request): string {
  return offerPinCookieName + '=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax' + (isSecureRequest(request) ? '; Secure' : '');
}

export function hasOfferPinCookie(request: Request): boolean {
  const cookie = request.headers.get('cookie') ?? '';
  return cookie.split(';').some((entry) => entry.trim().startsWith(offerPinCookieName + '='));
}

export function readPinnedOffer(request: Request, signingSalt: string, nowSec = Math.floor(Date.now() / 1000)): PinnedOffer | null {
  const header = request.headers.get('cookie') ?? '';
  const matches = header.split(';').map((entry) => entry.trim()).filter((entry) => entry.startsWith(offerPinCookieName + '='));
  if (matches.length !== 1) return null;
  const raw = matches[0].slice(offerPinCookieName.length + 1);
  const parsed = PIN_PATTERN.exec(raw);
  if (!parsed) return null;
  const [, seed, expiryText, versionText, armText, currencyText, signed] = parsed;
  if (!isCurrency(currencyText)) return null;
  const expiry = Number(expiryText);
  const remaining = expiry - nowSec;
  if (remaining <= 0 || remaining > offerPinTtlSeconds) return null;
  const payload = raw.slice(0, raw.length - signed.length - 1);
  const expected = pinMac(signingSalt, payload);
  if (signed.length !== expected.length || !timingSafeEqual(Buffer.from(signed), Buffer.from(expected))) return null;
  return {
    seed,
    expiry,
    subjectId: subjectFromSeed(seed),
    manifestVersion: Number(versionText),
    arm: armText as OfferArm,
    currency: currencyText,
  };
}

// Growth safe_label accepts UUIDs, not raw 64-character subject hashes.
function exposureId(subject: string, version: number, currency: string): string {
  const hex = createHash('sha256').update(JSON.stringify([subject, version, currency])).digest('hex');
  return [hex.slice(0, 8), hex.slice(8, 12), '8' + hex.slice(13, 16), 'a' + hex.slice(17, 20), hex.slice(20, 32)].join('-');
}

// A decision can survive sign-in, but it isn't an exposure. Only the page that
// acknowledges a rendered offer gets a checkout receipt, never an ambient cookie.
function proof(salt: string, pin: PinnedOffer, purpose: 'render' | 'checkout') {
  return pinMac(salt, [purpose, pin.seed, pin.expiry, pin.manifestVersion, pin.arm, pin.currency].join('.'));
}

function matches(input: unknown, expected: string) {
  return typeof input === 'string' && /^[A-Za-z0-9_-]{43}$/.test(input) && timingSafeEqual(Buffer.from(input), Buffer.from(expected));
}

type Options = { env?: Record<string, string | undefined>; client?: typeof growthClient };
type Presentation = { variant: OfferArm; manifestVersion: number; render: string };

export async function pricingOffer(request: Request, currency: Currency, granted: unknown, options?: Options):
Promise<{ offer?: Presentation; setCookie?: string }> {
  if (!checkoutAnalyticsAllowed(request, granted)) return hasOfferPinCookie(request) ? { setCookie: clearOfferPinCookie(request) } : {};
  const config = liveOpsConfig(options?.env);
  if (!config || currency !== 'USD') return {};
  try {
    const salt = config.signingSalt;
    let pin = readPinnedOffer(request, salt);
    let setCookie: string | undefined;
    if (!pin) {
      const seed = randomBytes(16).toString('hex');
      const subjectId = subjectFromSeed(seed);
      const decision = await decideOffer(await (options?.client ?? growthClient)(config), salt, subjectId);
      if (!decision) return {};
      pin = { seed, subjectId, currency, expiry: Math.floor(Date.now() / 1000) + offerPinTtlSeconds, ...decision };
      setCookie = formatOfferPinCookie(request, salt, pin);
    }
    if (pin.arm === 'holdout' || pin.currency !== currency) return { setCookie };
    return { setCookie, offer: { variant: pin.arm, manifestVersion: pin.manifestVersion, render: proof(salt, pin, 'render') } };
  } catch { return {}; }
}

export async function acknowledgeOffer(request: Request, currency: Currency, granted: unknown, rendered: unknown, options?: Options) {
  if (currency !== 'USD' || !checkoutAnalyticsAllowed(request, granted)) return;
  const config = liveOpsConfig(options?.env);
  if (!config) return;
  const pin = readPinnedOffer(request, config.signingSalt);
  const offer = rendered as Partial<Presentation> | undefined;
  if (!pin || pin.currency !== currency || pin.arm === 'holdout' || offer?.variant !== pin.arm ||
      offer.manifestVersion !== pin.manifestVersion || !matches(offer.render, proof(config.signingSalt, pin, 'render'))) return;
  try {
    const client = await (options?.client ?? growthClient)(config);
    if (await confirmExposure(client, pin, exposureId(pin.subjectId, pin.manifestVersion, currency))) {
      return proof(config.signingSalt, pin, 'checkout');
    }
  } catch { /* No confirmed presentation, no credit. */ }
}

export function resolveCheckoutLiveOps(request: Request, granted: unknown, currency: Currency, receipt: unknown, options?: Options) {
  if (currency !== 'USD' || !checkoutAnalyticsAllowed(request, granted)) return;
  const config = liveOpsConfig(options?.env);
  if (!config) return;
  const pin = readPinnedOffer(request, config.signingSalt);
  if (!pin || pin.arm === 'holdout' || pin.currency !== currency || !matches(receipt, proof(config.signingSalt, pin, 'checkout'))) return;
  return { subjectId: pin.subjectId, manifestVersion: String(pin.manifestVersion) };
}
