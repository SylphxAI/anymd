import assert from 'node:assert/strict';
import { test } from 'node:test';
import { consentKey } from './consent';
import type { Growth } from './growth-offer';
import { acknowledgeOffer, pricingOffer, readPinnedOffer, resolveCheckoutLiveOps } from './liveops-offer';

const env = { GROWTH_LIVEOPS_SERVER_KEY: 'test', GROWTH_LIVEOPS_SIGNING_SALT: 'test' };
function request(cookie?: string, gpc = false, choice = 'analytics') {
  const headers = new Headers({ Cookie: [consentKey + '=' + choice, cookie?.split(';')[0]].filter(Boolean).join('; ') });
  if (gpc) headers.set('Sec-GPC', '1');
  return new Request('https://localhost/pricing', { headers });
}
function sandbox(arm = 'value_proof') {
  const manifest = {
    product_slug: 'anymd', manifest_version: 7, list_price_parity_locked: true, delivery_mode: 'signed_cache',
    global_holdout: { workspace_id: 'workspace' }, currency: 'USD',
    layers: [{ layer_id: 'pricing-offer', knobs: [{ knob_id: 'pricing.offerEmphasis', kind: 'discrete_variant',
      arms: [{ arm_key: 'control' }, { arm_key: 'value_proof' }] }] }],
  };
  const assignment = { layer_id: 'pricing-offer', kind: 'discrete_variant', arm_key: arm, value: arm, payload: {} };
  const decision = { ...manifest, assignments: { 'pricing.offerEmphasis': assignment }, excluded: false, in_holdout: false };
  const receipt = { ...decision, accepted: true };
  const events: Record<string, unknown>[] = [];
  const sdk: Growth = {
    generateIdempotencyKey: () => '01955ca4-57b1-7c50-9a41-b948b830e120',
    liveops: {
      async fetchSignedManifest() { return { manifest }; },
      async verifyManifestSignature() { return true; },
      async recordFunnelEvent(event) { events.push(event); return receipt; },
    },
    operations: { async evaluate_subject() { return { ...decision, signature: 'fixture' }; } },
  };
  return { env, client: async () => sdk, sdk, decision, manifest, assignment, receipt, events };
}

for (const arm of ['control', 'value_proof']) test(`${arm}: only the signed, presented decision earns credit across sign-in`, async () => {
  const options = sandbox(arm);
  const { offer, setCookie } = await pricingOffer(request(), 'USD', true, options);
  assert.equal(offer?.variant, arm);
  assert.match(setCookie!, /HttpOnly; SameSite=Lax; Secure/);
  const pinned = request(setCookie);
  const subjectId = readPinnedOffer(pinned, 'test')!.subjectId;
  assert.equal(resolveCheckoutLiveOps(pinned, true, 'USD', offer?.render, options), undefined);
  assert.equal(await acknowledgeOffer(pinned, 'USD', true, { ...offer, manifestVersion: 8 }, options), undefined);
  assert.equal(await acknowledgeOffer(request(), 'USD', true, offer, options), undefined);
  assert.equal(options.events.length, 0);
  const receipt = await acknowledgeOffer(pinned, 'USD', true, offer, options);
  assert.ok(receipt);
  assert.equal(options.events[0].subject_id, subjectId);
  assert.equal(options.events[0].manifest_version, 7);
  options.manifest.manifest_version++;
  const signedIn = request(setCookie);
  const next = await pricingOffer(signedIn, 'USD', true, options);
  assert.deepEqual(next.offer, offer);
  assert.equal(await acknowledgeOffer(signedIn, 'USD', true, next.offer, options), receipt);
  assert.deepEqual(options.events[1], options.events[0]);
  assert.deepEqual(resolveCheckoutLiveOps(signedIn, true, 'USD', receipt, options), { subjectId, manifestVersion: '7' });
  assert.equal(resolveCheckoutLiveOps(signedIn, true, 'EUR', receipt, options), undefined);
  assert.equal(resolveCheckoutLiveOps(signedIn, true, 'USD', undefined, options), undefined);
  assert.equal(resolveCheckoutLiveOps(request(setCookie!.replace('.7.', '.8.')), true, 'USD', receipt, options), undefined);
  for (const blocked of [request(setCookie, true), request(setCookie, false, 'reject')]) {
    assert.match((await pricingOffer(blocked, 'USD', true, options)).setCookie!, /Max-Age=0/);
    assert.equal(await acknowledgeOffer(blocked, 'USD', true, offer, options), undefined);
    assert.equal(resolveCheckoutLiveOps(blocked, true, 'USD', receipt, options), undefined);
  }
  assert.equal(options.events.length, 2);
});

test('no SDK calls without eligible consent and USD; no exposure or receipt for permanent holdout', async () => {
  const options = sandbox();
  let calls = 0;
  options.client = async () => { calls++; return options.sdk; };
  await pricingOffer(request(), 'EUR', true, options);
  await pricingOffer(request(), 'USD', false, options);
  await pricingOffer(request(undefined, true), 'USD', true, options);
  assert.equal(calls, 0);
  options.decision.in_holdout = true;
  const { offer, setCookie } = await pricingOffer(request(), 'USD', true, options);
  assert.equal(offer, undefined);
  assert.ok(setCookie);
  assert.equal((await pricingOffer(request(setCookie), 'USD', true, options)).offer, undefined);
  assert.equal(await acknowledgeOffer(request(setCookie), 'USD', true, { variant: 'control' }, options), undefined);
  assert.equal(calls, 1);
  assert.equal(options.events.length, 0);
});

test('invalid, unsupported and failed decisions do not issue a render handle', async () => {
  for (const change of [
    (o: ReturnType<typeof sandbox>) => { o.sdk.liveops.verifyManifestSignature = async () => false; },
    (o: ReturnType<typeof sandbox>) => { o.manifest.currency = 'EUR'; },
    (o: ReturnType<typeof sandbox>) => { o.manifest.product_slug = 'different'; },
    (o: ReturnType<typeof sandbox>) => { o.manifest.list_price_parity_locked = false; },
    (o: ReturnType<typeof sandbox>) => { o.assignment.payload = { offer_v1: {} }; },
    (o: ReturnType<typeof sandbox>) => { o.decision.excluded = true; },
    (o: ReturnType<typeof sandbox>) => { o.decision.manifest_version = 8; },
    (o: ReturnType<typeof sandbox>) => { o.sdk.operations.evaluate_subject = async () => { throw Error(); }; },
  ]) {
    const o = sandbox();
    change(o);
    assert.deepEqual(await pricingOffer(request(), 'USD', true, o), {});
    assert.equal(o.events.length, 0);
  }
});

test('an unconfirmed exposure is not a checkout receipt', async () => {
  const options = sandbox();
  const { offer, setCookie } = await pricingOffer(request(), 'USD', true, options);
  options.receipt.accepted = false;
  assert.equal(await acknowledgeOffer(request(setCookie), 'USD', true, offer, options), undefined);
  options.receipt.accepted = true;
  options.receipt.assignments = sandbox('control').decision.assignments;
  assert.equal(await acknowledgeOffer(request(setCookie), 'USD', true, offer, options), undefined);
});
