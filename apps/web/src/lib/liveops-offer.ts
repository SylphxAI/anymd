import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { isCurrency, type Currency } from './catalog';
import { checkoutAnalyticsAllowed } from './signal-server';

export const offerPinCookieName = 'anymd_offer_v1';
export const offerPinTtlSeconds = 7 * 24 * 60 * 60;
export type OfferVariant = 'control' | 'value_proof';
export type OfferArm = OfferVariant | 'holdout';

export type LiveOpsConfig = {
  baseUrl: string;
  serverKey: string;
  signingSalt: string;
};

export type VerifiedLiveOpsManifest = {
  product_slug: 'anymd';
  manifest_version: number;
  currency: Currency;
  holdout_bps: number;
  arms: { arm_key: OfferVariant; weight_bps: number }[];
};

export type PinnedOffer = {
  seed: string;
  expiry: number;
  subjectId: string;
  manifestVersion: number;
  arm: OfferArm;
  currency: Currency;
};

export type OfferPresentationResult = {
  exposed: boolean;
  variant: OfferVariant;
  manifestVersion: number | null;
  currency: Currency;
  reusedPin: boolean;
  setCookie?: string;
};

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);
const FRESH_TTL_MS = 30_000;
const STALE_TTL_MS = 120_000;
const FETCH_TIMEOUT_MS = 600;
const FUNNEL_TIMEOUT_MS = 750;
const PIN_PATTERN = /^([a-f0-9]{32})\.([0-9]{10})\.([1-9]\d{0,8})\.(control|value_proof|holdout)\.([A-Z]{3})\.([A-Za-z0-9_-]{43})$/;

type ManifestCache = {
  key: string;
  manifest: VerifiedLiveOpsManifest;
  etag?: string;
  fetchedAtMs: number;
};

let manifestCache: ManifestCache | null = null;

export function resetLiveOpsManifestCacheForTest(): void {
  manifestCache = null;
}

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

function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return '[' + value.map(canonicalJson).join(',') + ']';
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return '{' + entries.map(([k, v]) => JSON.stringify(k) + ':' + canonicalJson(v)).join(',') + '}';
}

export function signLiveOpsManifestPayload(manifest: unknown, signingSalt: string): string {
  return createHmac('sha256', signingSalt).update(canonicalJson(manifest)).digest('hex');
}

function safeHexEqual(a: string, b: string): boolean {
  if (!/^[a-f0-9]{64}$/i.test(a) || !/^[a-f0-9]{64}$/i.test(b)) return false;
  return timingSafeEqual(Buffer.from(a.toLowerCase(), 'hex'), Buffer.from(b.toLowerCase(), 'hex'));
}

function extractOfferArms(layers: unknown): { arm_key: OfferVariant; weight_bps: number }[] | null {
  if (!Array.isArray(layers)) return null;
  for (const layer of layers) {
    if (!layer || typeof layer !== 'object') continue;
    const knobs = (layer as { knobs?: unknown }).knobs;
    if (!Array.isArray(knobs)) continue;
    for (const knob of knobs) {
      if (!knob || typeof knob !== 'object') continue;
      const rec = knob as { knob_id?: unknown; arms?: unknown };
      if (rec.knob_id !== 'pricing.offerEmphasis') continue;
      if (!Array.isArray(rec.arms) || rec.arms.length === 0) {
        return [{ arm_key: 'control', weight_bps: 10_000 }];
      }
      const parsed: { arm_key: OfferVariant; weight_bps: number }[] = [];
      for (const item of rec.arms) {
        if (!item || typeof item !== 'object') return null;
        const armRec = item as { arm_key?: unknown; weight_bps?: unknown };
        if (armRec.arm_key !== 'control' && armRec.arm_key !== 'value_proof') return null;
        if (typeof armRec.weight_bps !== 'number' || !Number.isInteger(armRec.weight_bps) || armRec.weight_bps < 0) return null;
        parsed.push({ arm_key: armRec.arm_key, weight_bps: armRec.weight_bps });
      }
      return parsed;
    }
  }
  return null;
}

export function verifySignedManifest(rawBody: string, signingSalt: string): VerifiedLiveOpsManifest | null {
  try {
    const envelope = JSON.parse(rawBody) as { manifest?: unknown; signature?: unknown };
    if (!envelope || typeof envelope !== 'object' || !envelope.manifest || typeof envelope.manifest !== 'object') return null;
    if (typeof envelope.signature !== 'string') return null;
    const expected = signLiveOpsManifestPayload(envelope.manifest, signingSalt);
    if (!safeHexEqual(envelope.signature, expected)) return null;
    const m = envelope.manifest as Record<string, unknown>;
    if (m.product_slug !== 'anymd' || m.list_price_parity_locked !== true) return null;
    if (typeof m.manifest_version !== 'number' || !Number.isSafeInteger(m.manifest_version) || m.manifest_version <= 0) return null;
    const currencyRaw = typeof m.currency === 'string' ? m.currency : 'USD';
    if (!isCurrency(currencyRaw)) return null;
    const holdout = typeof m.holdout_bps === 'number' && Number.isInteger(m.holdout_bps) && m.holdout_bps >= 0 && m.holdout_bps <= 10_000
      ? m.holdout_bps : null;
    if (holdout === null) return null;
    const arms = extractOfferArms(m.layers);
    if (!arms) return null;
    return {
      product_slug: 'anymd',
      manifest_version: m.manifest_version,
      currency: currencyRaw,
      holdout_bps: holdout,
      arms,
    };
  } catch {
    return null;
  }
}

function bucketBps(input: string): number {
  return Number(createHash('sha256').update(input).digest().readBigUInt64BE(0) % 10_000n);
}

export function assignOfferArm(manifest: VerifiedLiveOpsManifest, signingSalt: string, subjectId: string): OfferArm {
  if (bucketBps('growth.liveops.holdout.v1|' + signingSalt + '|' + subjectId) < manifest.holdout_bps) return 'holdout';
  const totalWeight = manifest.arms.reduce((sum, arm) => sum + arm.weight_bps, 0);
  if (totalWeight <= 0) return 'control';
  const slot = bucketBps([signingSalt, 'pricing-offer', subjectId].join('\x1f')) % totalWeight;
  let acc = 0;
  for (const arm of manifest.arms) {
    acc += arm.weight_bps;
    if (slot < acc) return arm.arm_key;
  }
  return 'control';
}

// Legacy pins could be issued without confirmed reporting.
function pinMac(signingSalt: string, payload: string): string {
  return createHmac('sha256', signingSalt).update(JSON.stringify(['anymd.liveops.pin.v2', payload])).digest('base64url');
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

export async function fetchActiveManifest(
  config: LiveOpsConfig,
  send: typeof fetch = fetch,
  nowMs = Date.now(),
): Promise<VerifiedLiveOpsManifest | null> {
  const cacheKey = config.baseUrl + '|' + config.signingSalt;
  if (manifestCache && manifestCache.key === cacheKey && nowMs - manifestCache.fetchedAtMs < FRESH_TTL_MS) {
    return manifestCache.manifest;
  }
  const headers: Record<string, string> = {
    Authorization: 'Bearer ' + config.serverKey,
    Accept: 'application/json',
  };
  if (manifestCache && manifestCache.key === cacheKey && manifestCache.etag) {
    headers['If-None-Match'] = manifestCache.etag;
  }
  try {
    const response = await send(config.baseUrl + '/v1/liveops/runtime/manifest?mode=signed', {
      method: 'GET',
      headers,
      redirect: 'error',
      cache: 'no-store',
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
    if (response.status === 304 && manifestCache && manifestCache.key === cacheKey) {
      manifestCache = { ...manifestCache, fetchedAtMs: nowMs };
      return manifestCache.manifest;
    }
    if (response.ok) {
      const verified = verifySignedManifest(await response.text(), config.signingSalt);
      if (verified) {
        manifestCache = { key: cacheKey, manifest: verified, etag: response.headers.get('etag') ?? undefined, fetchedAtMs: nowMs };
        return verified;
      }
    }
  } catch {
    /* Growth unavailability must never delay or fail pricing/checkout */
  }
  if (manifestCache && manifestCache.key === cacheKey && nowMs - manifestCache.fetchedAtMs < STALE_TTL_MS) {
    return manifestCache.manifest;
  }
  return null;
}

async function confirmAssignment(
  config: LiveOpsConfig,
  pin: Pick<PinnedOffer, 'subjectId' | 'manifestVersion' | 'arm' | 'currency'>,
  send: typeof fetch,
): Promise<boolean> {
  try {
    const response = await send(config.baseUrl + '/v1/liveops/runtime/manifest?subject_id=' + pin.subjectId, {
      method: 'GET', redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      headers: { Authorization: 'Bearer ' + config.serverKey, Accept: 'application/json' },
    });
    if (!response.ok) return false;
    const { signature, ...decision } = await response.json();
    if (typeof signature !== 'string' || !safeHexEqual(signature, signLiveOpsManifestPayload(decision, config.signingSalt))) return false;
    const assignment = decision.assignments?.['pricing.offerEmphasis'];
    const expected = pin.arm === 'holdout' ? 'control' : pin.arm;
    if (decision.accepted === false || decision.excluded || decision.list_price_parity_locked !== true || decision.manifest_version !== pin.manifestVersion ||
        decision.in_holdout !== (pin.arm === 'holdout') || assignment?.layer_id !== 'pricing-offer' ||
        assignment.kind !== 'discrete_variant' || assignment.arm_key !== expected) return false;
    // Anymd only supports emphasis, never a price override.
    return !Object.hasOwn(assignment.payload ?? {}, 'offer_v1');
  } catch {
    return false;
  }
}

// Growth safe_label accepts UUIDs, not raw 64-character subject hashes.
function exposureId(subject: string, version: number, currency: string): string {
  const hex = createHash('sha256').update(JSON.stringify([subject, version, currency])).digest('hex');
  return [hex.slice(0, 8), hex.slice(8, 12), '8' + hex.slice(13, 16), 'a' + hex.slice(17, 20), hex.slice(20, 32)].join('-');
}

async function reportOfferExposure(
  config: LiveOpsConfig,
  pin: { subjectId: string; manifestVersion: number; arm: OfferArm; currency: Currency },
  send: typeof fetch,
): Promise<boolean> {
  try {
    const response = await send(`${config.baseUrl}/v1/liveops/runtime/funnel-events`, {
      method: 'POST',
      redirect: 'error',
      cache: 'no-store',
      signal: AbortSignal.timeout(FUNNEL_TIMEOUT_MS),
      headers: { Authorization: `Bearer ${config.serverKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        subject_id: pin.subjectId,
        manifest_version: pin.manifestVersion,
        event_type: 'pricing_view',
        surface: 'pricing',
        idempotency_key: 'pricing_offer:' + exposureId(pin.subjectId, pin.manifestVersion, pin.currency),
        metadata: { currency: pin.currency },
      }),
    });
    if (!response.ok) return false;
    const event = await response.json();
    return event.accepted === true && !event.excluded && event.in_holdout === (pin.arm === 'holdout') &&
      event.assignments?.['pricing.offerEmphasis']?.arm_key === (pin.arm === 'holdout' ? 'control' : pin.arm);
  } catch {
    return false;
  }
}

export async function presentPricingOffer(
  request: Request,
  currency: Currency,
  analyticsGranted: unknown,
  options?: { env?: Record<string, string | undefined>; send?: typeof fetch; nowMs?: number },
): Promise<OfferPresentationResult> {
  const allowed = checkoutAnalyticsAllowed(request, analyticsGranted);
  if (!allowed) {
    return {
      exposed: false,
      variant: 'control',
      manifestVersion: null,
      currency,
      reusedPin: false,
      ...(hasOfferPinCookie(request) ? { setCookie: clearOfferPinCookie(request) } : {}),
    };
  }
  const config = liveOpsConfig(options?.env);
  if (!config) {
    return { exposed: false, variant: 'control', manifestVersion: null, currency, reusedPin: false };
  }
  const nowMs = options?.nowMs ?? Date.now();
  const nowSec = Math.floor(nowMs / 1000);
  const existing = readPinnedOffer(request, config.signingSalt, nowSec);
  // Preserve the originally exhibited offer version across manifest updates and sign-in.
  if (existing && existing.currency === currency) {
    return {
      exposed: true,
      variant: existing.arm === 'holdout' ? 'control' : existing.arm,
      manifestVersion: existing.manifestVersion,
      currency: existing.currency,
      reusedPin: true,
    };
  }
  const send = options?.send ?? fetch;
  const manifest = await fetchActiveManifest(config, send, nowMs);
  if (!manifest || manifest.currency !== currency) {
    return { exposed: false, variant: 'control', manifestVersion: null, currency, reusedPin: false };
  }
  const seed = existing ? existing.seed : randomBytes(16).toString('hex');
  const subjectId = subjectFromSeed(seed);
  const arm = assignOfferArm(manifest, config.signingSalt, subjectId);
  const expiry = nowSec + offerPinTtlSeconds;
  const candidate = { subjectId, manifestVersion: manifest.manifest_version, arm, currency };
  if (!await confirmAssignment(config, candidate, send) || !await reportOfferExposure(config, candidate, send)) {
    return { exposed: false, variant: 'control', manifestVersion: null, currency, reusedPin: false };
  }
  const setCookie = formatOfferPinCookie(request, config.signingSalt, { seed, expiry, manifestVersion: manifest.manifest_version, arm, currency }, nowSec);
  return {
    exposed: true,
    variant: arm === 'holdout' ? 'control' : arm,
    manifestVersion: manifest.manifest_version,
    currency,
    reusedPin: false,
    setCookie,
  };
}

// Resolves only an exhibited, cryptographically verified offer matching the checkout currency.
// Never performs a fresh manifest lookup so mid-session rollouts cannot rewrite attribution.
export function resolveCheckoutLiveOps(
  request: Request,
  analyticsGranted: unknown,
  currency: Currency,
  options?: { env?: Record<string, string | undefined>; nowSec?: number },
): { subjectId: string; manifestVersion: string } | undefined {
  if (!checkoutAnalyticsAllowed(request, analyticsGranted)) return undefined;
  const config = liveOpsConfig(options?.env);
  if (!config) return undefined;
  const pin = readPinnedOffer(request, config.signingSalt, options?.nowSec);
  if (!pin || pin.currency !== currency) return undefined;
  return { subjectId: pin.subjectId, manifestVersion: String(pin.manifestVersion) };
}
