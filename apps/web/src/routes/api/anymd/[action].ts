import type { APIEvent } from '@solidjs/start/server';
import { resolveEffectiveConsent } from '@sylphx/sdk/signal';
import { sessionRef } from '@/lib/auth';
import { isCurrency, price, product } from '@/lib/catalog';
import { knownEntrySurface } from '@/lib/entry-surface';
import { consentText, consentVersion } from '@/lib/money-public.generated';
import { reportCheckoutFailed } from '@/lib/checkout-failure-signal';
import { appOrigin, failure, field, HttpError, json, sameOriginJson } from '@/lib/http';
import { checkoutKey, entitlement, moneyConfig, moneyContext, processorUrl, readTokens } from '@/lib/money';
import { purchaseConversion } from '@/lib/purchase-conversion';
import { moneyCall } from '@/lib/money-http';
import { bindAtCheckout } from '@/lib/checkout-binding';
import { liveOpsMetadata } from '@/lib/liveops-metadata';
import { clearOfferPinCookie, hasOfferPinCookie, presentPricingOffer, resolveCheckoutLiveOps } from '@/lib/liveops-offer';
import { checkoutAnalyticsAllowed, reportCheckoutStarted } from '@/lib/signal-server';

export async function GET({request, params}: APIEvent) {
  if ((params).action !== 'account') return json({code:'not_found'},404);
  try {
    const ctx = await moneyContext(request);
    const jwt = await ctx.accessToken();
    const active = await entitlement(ctx, jwt);
    // getMine returns the effective feature, not grant rows. Never imply access
    // from an order, a receipt query parameter or a locally inferred plan.
    return json({sessionRef:sessionRef(ctx.config, ctx), plan:active ? 'Anymd Pro' : 'Free OSS', entitlementActive:active, features:active ? [product.key] : []});
  } catch (err) { return failure(err); }
}

export async function POST({request, params, locals}: APIEvent) {
  if (params.action === 'purchase-conversion') return purchaseConversion(request);
  try {
    const data = await sameOriginJson(request);
    const {action} = params;
    if (action === 'liveops-offer') {
      if (!isCurrency(data.currency)) throw new HttpError(400, 'invalid_request');
      const presented = await presentPricingOffer(request, data.currency, data.analyticsGranted);
      return json({
        exposed: presented.exposed,
        variant: presented.variant,
        manifestVersion: presented.manifestVersion,
        currency: presented.currency,
      }, 200, presented.setCookie ? { 'Set-Cookie': presented.setCookie } : {});
    }
    if (action === 'recover-legacy') {
      const cfg = moneyConfig(request);
      if (!cfg) throw new HttpError(503, 'billing_unconfigured');
      const proof = field(data, 'recoveryToken', /^[\w-]{1,4096}\.[\w-]{1,1024}$/);
      const body = await moneyCall(cfg, 'licence_tokens:recover', cfg.pk, {recovery_token:proof});
      return json({tokens:readTokens(body)});
    }
    const ctx = await moneyContext(request);
    const origin = appOrigin(request);
    const subject = {end_user:ctx.user.id};
    if (action === 'claim') {
      const id = field(data, 'checkoutSessionId', /^(?:chk|cs)_[a-zA-Z0-9_-]{1,124}$/);
      // Money validates possession or the verified payer email, never an
      // address submitted by this browser. Preserve the opaque Auth session
      // for Money's verified-email door rather than an email-less JWT.
      const claim_secret = data.claimSecret === undefined ? undefined : field(data,'claimSecret', /^[\w-]{8,512}$/);
      const result = await moneyCall(ctx.money, `checkout_sessions/${id}:claim`, ctx.token, claim_secret ? {claim_secret} : {}, request.headers.get('user-agent') ?? undefined);
      return json({claimed:result.claimed === true && result.claimed_by === ctx.user.id});
    }
    if (action === 'checkout') {
      const {currency} = data;
      if (!isCurrency(currency) || data.consent !== true) throw new HttpError(400, 'invalid_request');
      const key = field(data,'checkoutIntent', /^[a-f0-9]{64}$/);
      // Re-read Money even for a previously eligible page or a replay. Never
      // attribute a checkout attempt to an ownership lookup or refusal.
      if (data.sessionRef !== sessionRef(ctx.config, ctx)) throw new HttpError(409, 'session_changed');
      let active;
      try { active = await entitlement(ctx, await ctx.accessToken()); }
      catch (err) { return json({code:'access_unavailable'}, err instanceof HttpError ? err.status : 502); }
      if (active) throw new HttpError(409, 'already_pro');
      const keyForMoney = checkoutKey(request, ctx.money);
      const entrySurface = knownEntrySurface(data.entrySurface) ?? 'pricing';
      const cancel = new URLSearchParams({checkout:'cancelled', currency});
      if (entrySurface !== 'pricing') cancel.set('entry_surface', entrySurface);
      const analyticsAllowed = checkoutAnalyticsAllowed(request, data.analyticsGranted);
      const pinnedLiveOps = resolveCheckoutLiveOps(request, data.analyticsGranted, currency);
      // The BFF has already authenticated this exact subject. The privileged
      // server door alone may carry merchant-owned hosted waiver policy.
      const result = await moneyCall(ctx.money, 'checkout_sessions', keyForMoney, {
        subject, line_items:[{price:price.key, quantity:1}], currency_code:currency,
        metadata:{entry_surface:entrySurface, ...liveOpsMetadata(pinnedLiveOps ? { ...(locals as object), servedLiveOps: pinnedLiveOps } : locals, analyticsAllowed)},
        success_url:`${origin}/pro/thanks?session_id={CHECKOUT_SESSION_ID}`,
        cancel_url:`${origin}/pricing?${cancel}`,
        consent_collection:{terms_required:true, terms_text:consentText, terms_version:consentVersion},
      }, undefined, `anymd-${ctx.user.id}-${key}`, true).catch((error: unknown) => {
        void reportCheckoutFailed(request, data.analyticsGranted, key, entrySurface, error);
        throw error;
      });
      const url = processorUrl(result.url, 'checkout');
      const prefix = ctx.money.parent + '/checkout_sessions/';
      const id = typeof result.name === 'string' && result.name.startsWith(prefix) ? result.name.slice(prefix.length) : '';
      void reportCheckoutStarted(request, data.analyticsGranted, id, currency, entrySurface);
      if (analyticsAllowed) await bindAtCheckout(request, id, data);
      return json({url, gpc:resolveEffectiveConsent({storedChoice:'granted'}, request.headers).analytics_storage === 'denied'}, 200, !analyticsAllowed && hasOfferPinCookie(request) ? { 'Set-Cookie': clearOfferPinCookie(request) } : {});
    }
    if (action === 'billing-portal') {
      const jwt = await ctx.accessToken();
      const result = await moneyCall(ctx.money, 'portal_sessions:userCreate', jwt, {subject, return_url:`${origin}/billing`});
      return json({url:processorUrl(result.url,'billing-portal')});
    }
    return json({code:'not_found'},404);
  } catch (err) { return failure(err); }
}
