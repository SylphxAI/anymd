import assert from 'node:assert/strict';
import { test } from 'node:test';
import { consentKey } from './consent';
import { liveOpsMetadata } from './liveops-metadata';
import {
  clearOfferPinCookie,
  formatOfferPinCookie,
  offerPinCookieName,
  presentPricingOffer,
  readPinnedOffer,
  resetLiveOpsManifestCacheForTest,
  resolveCheckoutLiveOps,
  signLiveOpsManifestPayload,
  verifySignedManifest,
} from './liveops-offer';

const SALT = 'fixture_signing_salt_do_not_use_in_prod';
const SERVER_KEY = 'lvo_sk_fixture_key';
const ENV = {
  GROWTH_LIVEOPS_BASE_URL: 'https://growth.fixture.invalid',
  GROWTH_LIVEOPS_SERVER_KEY: SERVER_KEY,
  GROWTH_LIVEOPS_SIGNING_SALT: SALT,
};

function signedEnvelope(version: number, overrides: Record<string, unknown> = {}): string {
  const manifest = {
    product_slug: 'anymd',
    manifest_version: version,
    currency: 'USD',
    holdout_bps: 0,
    list_price_parity_locked: true,
    layers: [{
      layer_id: 'pricing-offer',
      knobs: [{
        knob_id: 'pricing.offerEmphasis',
        arms: [
          { arm_key: 'control', weight_bps: 0 },
          { arm_key: 'value_proof', weight_bps: 10000 },
        ],
      }],
    }],
    ...overrides,
  };
  return JSON.stringify({ manifest, signature: signLiveOpsManifestPayload(manifest, SALT) });
}

const assignment = {
  in_holdout: false,
  assignments: { 'pricing.offerEmphasis': { layer_id: 'pricing-offer', kind: 'discrete_variant', arm_key: 'value_proof' } },
};

function signedDecision(version: number, overrides: Record<string, unknown> = {}) {
  const decision = { ...assignment, manifest_version: version, list_price_parity_locked: true, ...overrides };
  return Response.json({ ...decision, signature: signLiveOpsManifestPayload(decision, SALT) });
}

function extractCookiePair(setCookie: string | undefined): string {
  assert.ok(setCookie);
  return setCookie.split(';')[0];
}

test('verifySignedManifest validates HMAC, product slug, and parity lock', () => {
  const ok = verifySignedManifest(signedEnvelope(7), SALT);
  assert.ok(ok);
  assert.equal(ok.manifest_version, 7);
  assert.equal(ok.currency, 'USD');
  assert.equal(verifySignedManifest(signedEnvelope(7).replace('"manifest_version":7', '"manifest_version":8'), SALT), null);
  assert.equal(verifySignedManifest(signedEnvelope(7, { product_slug: 'other' }), SALT), null);
  assert.equal(verifySignedManifest(signedEnvelope(7, { list_price_parity_locked: false }), SALT), null);
});

test('preserves originally exhibited offer version across mid-session manifest update and sign-in', async () => {
  resetLiveOpsManifestCacheForTest();
  let liveVersion = 7;
  const exposures: Record<string, unknown>[] = [];
  const mockFetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    if (url.endsWith('/v1/liveops/runtime/manifest?mode=signed')) {
      assert.equal((init?.headers as Record<string, string>)?.Authorization, 'Bearer ' + SERVER_KEY);
      return new Response(signedEnvelope(liveVersion), { status: 200 });
    }
    if (url.includes('/manifest?subject_id=')) return signedDecision(liveVersion);
    if (url.endsWith('/v1/liveops/runtime/funnel-events')) {
      exposures.push(JSON.parse(String(init?.body)) as Record<string, unknown>);
      return Response.json({ ...assignment, accepted: true });
    }
    throw new Error('unexpected url: ' + url);
  }) as typeof fetch;

  const t0 = 1_797_760_000_000;
  const initialReq = new Request('https://anymd.sylphx.com/api/anymd/liveops-offer', {
    method: 'POST',
    headers: { Cookie: consentKey + '=analytics' },
  });
  const firstDisplay = await presentPricingOffer(initialReq, 'USD', true, { env: ENV, send: mockFetch, nowMs: t0 });
  assert.equal(firstDisplay.exposed, true);
  assert.equal(firstDisplay.variant, 'value_proof');
  assert.equal(firstDisplay.manifestVersion, 7);
  assert.equal(firstDisplay.currency, 'USD');
  assert.equal(firstDisplay.reusedPin, false);
  assert.equal(exposures.length, 1);
  assert.equal(exposures[0].manifest_version, 7);
  const pinCookie = extractCookiePair(firstDisplay.setCookie);

  // Operator updates live manifest from v7 -> v8 before user completes sign-in.
  liveVersion = 8;
  resetLiveOpsManifestCacheForTest();

  const postLoginReq = new Request('https://anymd.sylphx.com/api/anymd/liveops-offer', {
    method: 'POST',
    headers: { Cookie: consentKey + '=analytics; ' + pinCookie },
  });
  const postLoginDisplay = await presentPricingOffer(postLoginReq, 'USD', true, { env: ENV, send: mockFetch, nowMs: t0 + 60_000 });
  assert.equal(postLoginDisplay.exposed, true);
  assert.equal(postLoginDisplay.manifestVersion, 7);
  assert.equal(postLoginDisplay.reusedPin, true);
  assert.equal(postLoginDisplay.setCookie, undefined);
  assert.equal(exposures.length, 1);

  // Checkout binds original v7 (never v8) when currency matches USD.
  const checkoutReq = new Request('https://anymd.sylphx.com/api/anymd/checkout', {
    method: 'POST',
    headers: { Cookie: consentKey + '=analytics; ' + pinCookie },
  });
  const resolvedUsd = resolveCheckoutLiveOps(checkoutReq, true, 'USD', { env: ENV, nowSec: Math.floor((t0 + 60_000) / 1000) });
  assert.ok(resolvedUsd);
  assert.equal(resolvedUsd.manifestVersion, '7');
  assert.equal(resolvedUsd.subjectId, exposures[0].subject_id);
  assert.deepEqual(liveOpsMetadata({ servedLiveOps: resolvedUsd }, true), {
    liveops_product_slug: 'anymd',
    liveops_subject_id: resolvedUsd.subjectId,
    liveops_manifest_version: '7',
  });

  // Currency mismatch (EUR checkout against USD pin) omits LiveOps attribution cleanly.
  assert.equal(resolveCheckoutLiveOps(checkoutReq, true, 'EUR', { env: ENV, nowSec: Math.floor((t0 + 60_000) / 1000) }), undefined);
});

test('unexhibited, rejected, GPC, and tampered cookies emit zero exposures and zero assignment metadata', async () => {
  resetLiveOpsManifestCacheForTest();
  let fetchCalls = 0;
  const countingFetch = (async () => {
    fetchCalls++;
    return new Response(signedEnvelope(7), { status: 200 });
  }) as typeof fetch;

  const seed = '0123456789abcdef0123456789abcdef';
  const nowSec = 1_797_760_000;
  const validCookie = extractCookiePair(formatOfferPinCookie(
    new Request('https://anymd.sylphx.com/pricing'),
    SALT,
    { seed, expiry: nowSec + 3600, manifestVersion: 7, arm: 'value_proof', currency: 'USD' },
    nowSec,
  ));

  // Rejected consent clears existing pin and never calls Growth.
  const rejectedReq = new Request('https://anymd.sylphx.com/api/anymd/liveops-offer', {
    method: 'POST',
    headers: { Cookie: consentKey + '=analytics; ' + validCookie },
  });
  const rejRes = await presentPricingOffer(rejectedReq, 'USD', false, { env: ENV, send: countingFetch, nowMs: nowSec * 1000 });
  assert.equal(rejRes.manifestVersion, null);
  assert.equal(rejRes.exposed, false);
  assert.equal(rejRes.variant, 'control');
  assert.equal(rejRes.setCookie, clearOfferPinCookie(rejectedReq));
  assert.equal(resolveCheckoutLiveOps(rejectedReq, false, 'USD', { env: ENV, nowSec }), undefined);

  // Sec-GPC: 1 overrides even a granted consent cookie and emits nothing.
  const gpcReq = new Request('https://anymd.sylphx.com/api/anymd/liveops-offer', {
    method: 'POST',
    headers: { Cookie: consentKey + '=all; ' + validCookie, 'Sec-GPC': '1' },
  });
  const gpcRes = await presentPricingOffer(gpcReq, 'USD', true, { env: ENV, send: countingFetch, nowMs: nowSec * 1000 });
  assert.equal(gpcRes.variant, 'control');
  assert.equal(gpcRes.manifestVersion, null);
  assert.equal(gpcRes.exposed, false);
  assert.equal(gpcRes.setCookie, clearOfferPinCookie(gpcReq));
  assert.equal(resolveCheckoutLiveOps(gpcReq, true, 'USD', { env: ENV, nowSec }), undefined);
  assert.equal(fetchCalls, 0);

  // Unexhibited browser (no pin cookie) produces no LiveOps checkout metadata.
  const unexhibitedReq = new Request('https://anymd.sylphx.com/api/anymd/checkout', {
    method: 'POST',
    headers: { Cookie: consentKey + '=analytics' },
  });
  assert.equal(resolveCheckoutLiveOps(unexhibitedReq, true, 'USD', { env: ENV, nowSec }), undefined);

  // Tampered or duplicate pin cookies fail closed.
  const tampered = validCookie.slice(0, -1) + (validCookie.endsWith('A') ? 'B' : 'A');
  assert.equal(readPinnedOffer(new Request('https://anymd.sylphx.com/', { headers: { Cookie: tampered } }), SALT, nowSec), null);
  assert.equal(readPinnedOffer(new Request('https://anymd.sylphx.com/', { headers: { Cookie: validCookie + '; ' + validCookie } }), SALT, nowSec), null);
  assert.ok(offerPinCookieName);
});

for (const [failure, reply] of Object.entries({
  'assignment unavailable': () => new Response(null, { status: 503 }),
  'assignment rejected': () => signedDecision(7, { accepted: false }),
  'assignment unsigned': () => Response.json(assignment),
  'assignment stale': () => signedDecision(8),
  'assignment missing': () => signedDecision(7, { assignments: {} }),
  'exposure unavailable': () => new Response(null, { status: 503 }),
  'exposure timeout': () => { throw new Error('timeout'); },
  'exposure malformed': () => new Response('oops'),
  'exposure unconfirmed': () => Response.json(assignment),
  'exposure rejected': () => Response.json({ ...assignment, accepted: false }),
  'exposure excluded': () => Response.json({ ...assignment, accepted: true, excluded: true }),
  'exposure mismatched': () => Response.json({ ...assignment, accepted: true, in_holdout: true }),
})) {
  test(failure + ' returns unpinned control', async () => {
    resetLiveOpsManifestCacheForTest();
    const calls: string[] = [];
    const send = (async (input: string | URL | Request) => {
      const url = new URL(String(input));
      if (url.searchParams.has('mode')) return new Response(signedEnvelope(7));
      const stage = url.searchParams.has('subject_id') ? 'assignment' : 'exposure';
      calls.push(stage);
      return failure.startsWith(stage) ? reply() : signedDecision(7);
    }) as typeof fetch;
    const request = new Request('https://anymd.sylphx.com/pricing', { headers: { Cookie: consentKey + '=analytics' } });
    const result = await presentPricingOffer(request, 'USD', true, { env: ENV, send });
    assert.deepEqual(calls, failure.startsWith('assignment') ? ['assignment'] : ['assignment', 'exposure']);
    assert.deepEqual(result, { exposed: false, variant: 'control', manifestVersion: null, currency: 'USD', reusedPin: false });
  });
}
