import { serve } from 'bun';
import { createHmac, randomBytes } from 'node:crypto';
function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return '[' + value.map(canonicalJson).join(',') + ']';
  const entries = Object.entries(value as Record<string, unknown>).filter(([, v]) => v !== undefined).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return '{' + entries.map(([k, v]) => JSON.stringify(k) + ':' + canonicalJson(v)).join(',') + '}';
}
const signLiveOpsManifestPayload = (manifest: unknown, salt: string) => createHmac('sha256', salt).update(canonicalJson(manifest)).digest('hex');
import { fixtureApp, fixtureAuth, fixtureLegacySession, fixtureMoneyParent, fixturePublishable, fixtureSecret, fixtureTenant, providerAuthorize } from './origins';

const tickets = new Map<string, {is_new_user?: boolean}>();
function issueTicket(request: Request) {
  const ticket = randomBytes(24).toString('base64url');
  const scenario = request.headers.get('user-agent');
  tickets.set(ticket, scenario === 'anymd-fixture-new-user' ? {is_new_user:true}
    : scenario === 'anymd-fixture-returning-user' ? {is_new_user:false} : {});
  return ticket;
}
const fixtureUser = 'usr_fixture001';
const activeSessions = new Map<string, string>();
const moneyTokens = new Map<string, string>();
const proCases = new Map<string, {state:string; reads:number; attempts:unknown[]}>();
const legacySession = fixtureLegacySession;
activeSessions.set(legacySession, fixtureUser);
const flow = randomBytes(32).toString('base64url');
const challenges = new Map<string, string>();
const checkoutMetadata = new Map<string, unknown>();
const bindings = new Map<string, unknown[]>();
const checkoutBatches = new Map<string, unknown[]>();
const fixturePort = Number(process.env.ANYMD_FIXTURE_PORT ?? 3031);
const appOrigin = process.env.ANYMD_APP_ORIGIN ?? fixtureApp;
const authOrigin = process.env.ANYMD_FIXTURE_ORIGIN ?? fixtureAuth;
const liveOpsSalt = process.env.GROWTH_LIVEOPS_SIGNING_SALT ?? '';
const liveOpsKey = process.env.GROWTH_LIVEOPS_SERVER_KEY ?? '';
const assignment = {
  in_holdout: false,
  assignments: { 'pricing.offerEmphasis': { layer_id: 'pricing-offer', kind: 'discrete_variant', arm_key: 'value_proof' } },
};
let liveOpsVersion = 7;
const liveOpsExposures: unknown[] = [];
serve({ hostname: '127.0.0.1', port: fixturePort, tls:{cert:process.env.NITRO_SSL_CERT, key:process.env.NITRO_SSL_KEY}, async fetch(request: Request) {
  const url = new URL(request.url);
  if (url.pathname === '/health') return new Response('ok');
  // A unique account per journey; mutations never depend on read count or worker order.
  if (url.pathname === '/test/pro') {
    const id = url.searchParams.get('id') ?? '';
    if (!/^[a-f0-9]{24}$/.test(id)) return new Response(null, {status:400});
    const user = 'usr_' + id;
    const scenario = proCases.get(user);
    if (request.method === 'GET') return Response.json(scenario ?? null);
    const state = url.searchParams.get('state') ?? '';
    if (request.method !== 'POST' || !['free', 'owner', 'unavailable', 'mismatch'].includes(state)) return new Response(null, {status:400});
    if (scenario) scenario.state = state;
    else proCases.set(user, {state, reads:0, attempts:[]});
    const session = 'identity_org_session_' + id;
    activeSessions.set(session, user);
    return Response.json({session});
  }
  if (liveOpsSalt && liveOpsKey) {
    if (url.pathname === '/test/liveops-reset' && request.method === 'POST') { liveOpsVersion = 7; liveOpsExposures.length = 0; return Response.json({ ok: true }); }
    if (url.pathname === '/test/liveops-version' && request.method === 'POST') { const body = await request.json() as { version?: number }; liveOpsVersion = Number(body.version ?? 7); return Response.json({ version: liveOpsVersion }); }
    if (url.pathname === '/test/liveops-exposures') return Response.json(liveOpsExposures);
    if (url.pathname === '/v1/liveops/runtime/manifest' && request.method === 'GET' && request.headers.get('authorization') === 'Bearer ' + liveOpsKey) {
      if (url.searchParams.has('subject_id')) {
        const decision = { ...assignment, manifest_version: liveOpsVersion, list_price_parity_locked: true };
        return Response.json({ ...decision, signature: signLiveOpsManifestPayload(decision, liveOpsSalt) });
      }
      const manifest = { product_slug: 'anymd', manifest_version: liveOpsVersion, currency: 'USD', holdout_bps: 0, list_price_parity_locked: true, layers: [{ layer_id: 'pricing-offer', knobs: [{ knob_id: 'pricing.offerEmphasis', arms: [{ arm_key: 'value_proof', weight_bps: 10000 }] }] }] };
      return Response.json({ manifest, signature: signLiveOpsManifestPayload(manifest, liveOpsSalt) });
    }
    if (url.pathname === '/v1/liveops/runtime/funnel-events' && request.method === 'POST' && request.headers.get('authorization') === 'Bearer ' + liveOpsKey) {
      liveOpsExposures.push(await request.json());
      return Response.json({ ...assignment, accepted: true });
    }
  }
  if (url.pathname === '/v1/whoami' && request.method === 'GET' &&
      request.headers.get('accept') === 'application/json' &&
      request.headers.get('authorization') === 'Bearer ' + ['sylphx', 'sk', 'test', 'fixture'].join('_')) {
    return Response.json({ env: fixtureMoneyParent });
  }
  if (url.pathname === '/test/bindings') return Response.json(bindings.get(url.searchParams.get('id') ?? '') ?? []);
  if (url.pathname === '/v1/events/attribution_bindings' && request.method === 'POST' &&
      request.headers.get('x-sylphx-key') === fixturePublishable && !request.headers.has('authorization') &&
      !request.headers.has('cookie') && !request.headers.has('origin')) {
    const body = await request.json();
    const id = body.checkout_session_id;
    bindings.set(id, [...(bindings.get(id) ?? []), body]);
    return Response.json({binding_id:'fixture', checkout_session_id:id, processor_session_id:null, expires_at:'2030-01-01T00:00:00Z'}, {status:201});
  }
  if (url.pathname === '/test/checkout-batches') return Response.json(checkoutBatches.get(url.searchParams.get('event') ?? '') ?? []);
  if (url.pathname === '/v1/analytics/events:batch' && request.method === 'POST' &&
      request.headers.get('x-sylphx-key') === fixturePublishable && !request.headers.has('authorization')) {
    const body = await request.json();
    const event = body.events?.[0];
    if (body.consent === 'granted' && ['checkout_started', 'checkout_failed', 'purchase'].includes(event?.event_name)) {
      const rows = checkoutBatches.get(event.event_id) ?? [];
      checkoutBatches.set(event.event_id, [...rows, event]);
      if (event.event_name !== 'checkout_started') return new Response(null, {status:204});
      await Bun.sleep(500);
    }
    return new Response(null, {status:503, headers:{'Access-Control-Allow-Origin':'*'}});
  }
  if (url.pathname === '/test/checkout-metadata') return Response.json(checkoutMetadata.get(url.searchParams.get('intent') ?? '') ?? null);
  if (url.pathname === '/v1/client/oauth/google/start' && url.searchParams.get('session_mode') === 'server' &&
      request.headers.get('authorization') === 'Bearer ' + fixturePublishable) {
    const callback = new URL(url.searchParams.get('redirect_url')!);
    if (![appOrigin, fixtureApp, 'https://anymd.sylphx.com', 'https://web-5645d7.sylphx.app'].includes(callback.origin) || callback.pathname !== '/api/auth/callback') return new Response(null, {status:400});
    callback.searchParams.set('auth_ticket', issueTicket(request));
    return Response.redirect(providerAuthorize + '?' + new URLSearchParams({fixture_callback:callback.href}), 303);
  }
  const checkoutCollection = '/v1/' + fixtureMoneyParent + '/checkout_sessions';
  if (url.pathname === '/v1/money/checkout_sessions:redeem' && request.method === 'POST' &&
      request.headers.get('authorization') === 'Bearer ' + ['sylphx', 'pk', 'test', 'fixture'].join('_')) {
    const data = await request.json();
    const scenario = /^cs_live_Fixture([A-Za-z]+)$/.exec(data.checkout_session)?.[1];
    if (!scenario) return new Response(null, {status:404});
    const checkout_session = fixtureMoneyParent + '/checkout_sessions/chk-' + scenario;
    if (scenario === 'WrongTenant') return Response.json({checkout_session:'orgs/org_other/projects/prj_fixture/envs/env_fixture/checkout_sessions/chk-external', paid:true});
    return Response.json({checkout_session, paid:scenario !== 'RedeemUnpaid'}, {status:scenario === 'RedeemCreated' ? 201 : 200});
  }
  if (url.pathname.startsWith(checkoutCollection) && request.headers.get('authorization') === 'Bearer ' + ['sylphx', 'sk', 'test', 'fixture'].join('_')) {
    const scenario = /^\/chk-([A-Za-z]+)$/.exec(url.pathname.slice(checkoutCollection.length))?.[1];
    if (request.method === 'GET' && scenario) return Response.json({
      name:scenario === 'WrongName' ? fixtureMoneyParent + '/checkout_sessions/chk-other' : url.pathname.slice(4),
      subject:{end_user:scenario === 'WrongUser' ? 'usr_other001' : fixtureUser},
      processor_session_id:'cs_live_Fixture' + (scenario === 'WrongSid' ? 'Other' : scenario),
      livemode:scenario !== 'NotLive', state:scenario === 'Incomplete' ? 'open' : 'complete',
      payment_status:scenario === 'Unpaid' ? 'unpaid' : 'paid', denied_reason:scenario === 'Denied' ? 'refund' : '',
      amount_total:scenario === 'JPY' ? '4639' : scenario === 'BadAmount' ? -2900 : 2999,
      currency_code:scenario === 'JPY' ? 'JPY' : scenario === 'BadCurrency' ? 'usd' : 'USD',
      line_items:[{price:'anymd_pro', quantity:1}], metadata:{entry_surface:'pricing'},
    });
    const processor_session_id = 'cs_test_Fixture123';
    if (request.method === 'POST' && url.pathname === checkoutCollection && !url.search) {
      const data = await request.json();
      const user = data.subject?.end_user;
      const scenario = proCases.get(user);
      scenario?.attempts.push(data);
      const prefix = `anymd-${user}-`;
      const key = request.headers.get('idempotency-key');
      const intent = key?.startsWith(prefix) ? key.slice(prefix.length) : '';
      if ((user === fixtureUser || scenario) && data.line_items?.[0]?.price === 'anymd_pro' &&
          new URL(data.success_url).searchParams.get('session_id') === '{CHECKOUT_SESSION_ID}' && /^[a-f0-9]{64}$/.test(intent)) {
        checkoutMetadata.set(intent, data.metadata);
        // Keep parallel browser journeys isolated, including idempotent retries.
        const sessionName = checkoutCollection.slice(4) + '/chk-' + intent.slice(8, 32);
        return Response.json({name:sessionName, processor_session_id, url:'https://checkout.stripe.com/c/pay/' + processor_session_id});
      }
    }
  }

  const instance = {id:fixtureTenant, slug:'anymd-fixture', environment:'test'};
  if (url.pathname === '/v1/client/config' && request.headers.get('authorization') === 'Bearer ' + fixturePublishable) {
    return Response.json(request.headers.get('user-agent') !== 'anymd-test-no-passwordless' ? {
      instance,
      social: [{ provider: 'google', credentials: 'shared' }, {provider:'apple', credentials:'shared'}, {provider:'github', credentials:'custom', start_url:authOrigin + '/oauth/github/start'}],
      methods: { passkey: true, email_otp: true, password: true, sign_up: true },
    } : {
      instance,
      social: [{ provider: 'google', credentials: 'shared' }, {provider:'apple', credentials:'shared'}, {provider:'github', credentials:'custom', start_url:authOrigin + '/oauth/github/start'}],
      methods: { passkey: false, email_otp: false, password: true, sign_up: true },
    });
  }
  const presented = request.headers.get('authorization')?.slice('Bearer '.length) ?? '';
  if (url.pathname === '/v1/client/token' && request.method === 'POST' && request.headers.get('x-sylphx-caller-key') === fixturePublishable) {
    if (!activeSessions.has(presented)) return new Response(null, {status:401});
    const access_token = `fixture.${randomBytes(18).toString('base64url')}.money`;
    moneyTokens.set(access_token, presented);
    return Response.json({access_token});
  }
  if (url.pathname === `/v1/money/${fixtureMoneyParent}/entitlement_grants:getMine` && request.method === 'GET' &&
      url.searchParams.get('feature') === 'anymd_pro' && request.headers.get('x-sylphx-key') === ['sylphx', 'pk', 'test', 'fixture'].join('_')) {
    const user = activeSessions.get(moneyTokens.get(presented) ?? '');
    if (!user) return new Response(null, {status:401});
    const scenario = proCases.get(user);
    if (scenario) scenario.reads++;
    if (scenario?.state === 'unavailable') return Response.json({code:'UNAVAILABLE'}, {status:503});
    return Response.json({subject_id:scenario?.state === 'mismatch' ? fixtureUser : user, entitled:scenario?.state === 'owner'});
  }
  if (url.pathname === '/v1/sessions/current' && request.headers.get('x-sylphx-caller-key') === fixturePublishable) {
    if (!activeSessions.has(presented)) return Response.json({code:'unauthorized'}, {status:401});
    return Response.json({ session: { principal: {
      project_id: fixtureTenant, principal_id: activeSessions.get(presented), primary_email: 'test@example.invalid', state: 'active',
    } } });
  }
  if (request.method === 'POST' && url.pathname === '/v1/client/sign-out') {
    // The shared legacy fixture is read by concurrent test projects.
    if (presented !== legacySession) activeSessions.delete(presented);
    return new Response(null, {status:204});
  }
  if (request.method === 'POST' && url.pathname === '/v1/client/tickets:redeem' && request.headers.get('authorization') === 'Bearer ' + fixtureSecret) {
    const {ticket} = await request.json();
    const signup = tickets.get(ticket);
    if (!signup) return new Response(null, { status:401 });
    tickets.delete(ticket);
    const token = randomBytes(24).toString('base64url');
    activeSessions.set(token, fixtureUser);
    return Response.json({session:{token, expires_at:Math.floor(Date.now()/1000)+3600}, user:{id:fixtureUser, email_verified:true}, ...signup});
  }
  if (request.method === 'POST' && request.headers.get('authorization') === 'Bearer ' + fixturePublishable) {
    const body = await request.json();
    if (request.headers.get('user-agent') !== 'anymd-test-no-passwordless') {
      if (url.pathname === '/v1/client/continue' && /^[^@]+@example\.invalid$/.test(body.email) &&
          body.method === 'email_otp' && body.session_mode === 'server') {
        return Response.json({ step: 'email_otp', flow, expires_in: 600 });
      }
      if (url.pathname === '/v1/client/continue/verify' && body.flow === flow && body.code === '123456') return Response.json({ticket:issueTicket(request)});
      if (url.pathname === '/v1/client/sign-in/passkey/begin' && body.rp_id === 'localhost' && body.origin === appOrigin) {
        const id = randomBytes(16).toString('base64url');
        const challenge = randomBytes(32).toString('base64url');
        challenges.set(id, challenge);
        return Response.json({ challenge_id: id, challenge, rp_id: body.rp_id, allowed_credential_ids: [] });
      }
      if (url.pathname === '/v1/client/sign-in/passkey/verify' && body.session_mode === 'server') {
        const challenge = challenges.get(body.challenge_id);
        const data = JSON.parse(Buffer.from(body.client_data_json, 'base64url').toString());
        if (challenge && data.challenge === challenge && data.origin === appOrigin &&
            data.type === 'webauthn.get' && body.credential_id && body.signature && body.authenticator_data) {
          challenges.delete(body.challenge_id);
          return Response.json({ticket:issueTicket(request)});
        }
      }
    }
    return Response.json({ code: 'auth_refused' }, { status: 401 });
  }
  return new Response(null, { status: 404 });
} });
