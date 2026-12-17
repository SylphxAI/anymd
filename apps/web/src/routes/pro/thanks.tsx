import { A, useSearchParams } from '@solidjs/router';
import { createEffect, createMemo, createSignal, onCleanup, onMount } from 'solid-js';
import { useCookieConsent } from '@/components/cookie-consent';
import { liveCheckoutSession } from '@/lib/google-ads';
import { PageMeta } from '@/components/page-meta';
import { CliLogin, LegacyRecovery } from '@/components/commerce';
import { single } from '@/lib/request-query';

export default function Page() {
  const [query] = useSearchParams();
  const consent = useCookieConsent();
  const [receipt, setReceipt] = createSignal(single(query.session_id));
  const [ready, setReady] = createSignal(false);
  onMount(() => {
    const url = new URL(location.href);
    if (url.searchParams.has('session_id')) {
      const ids = url.searchParams.getAll('session_id');
      setReceipt(ids.length === 1 ? ids[0] : undefined);
      url.searchParams.delete('session_id');
      history.replaceState(history.state, '', url);
    }
    setReady(true);
  });
  const analyticsConsent = createMemo(consent.analyticsAllowed);
  createEffect(() => {
    const sid = receipt();
    const analytics = analyticsConsent();
    if (!ready() || !liveCheckoutSession(sid) || !analytics) return;
    const controller = new AbortController();
    onCleanup(() => controller.abort());
    void Promise.resolve().then(async () => {
      if (controller.signal.aborted || !consent.analyticsAllowed()) return;
      await fetch('/api/anymd/purchase-conversion', {
        method:'POST', headers:{'Content-Type':'application/json'},
        body:JSON.stringify({session_id:sid, analytics_consent:analytics, ads_consent:false}),
        cache:'no-store', redirect:'error', referrerPolicy:'strict-origin', signal:controller.signal,
      });
    }).catch(() => { /* Measurement never blocks recovery or activation. */ });
  });
  return <section class="wrap page-shell">
    <PageMeta title="Activate Anymd Pro" robots="noindex" />
    <header class="page-heading"><span class="eyebrow">ANYMD PRO</span><h1>Activate Anymd Pro</h1>
      <p>After your one-time purchase clears, Pro is available on the account you used at checkout. There’s no subscription.</p>
    </header>
    <LegacyRecovery />
    <div class="panel stack max-w-3xl">
      <CliLogin />
      <p class="muted">If Pro doesn’t show up yet, <A class="inline-link" href="/dashboard">check your plan</A> before paying again.</p>
    </div>
    {receipt() && <p class="mt-6 muted">Bought Pro before account checkout? <A class="inline-link" href={'/recover?session_id=' + encodeURIComponent(receipt() ?? '')}>Link a legacy purchase</A>.</p>}
  </section>;
}
