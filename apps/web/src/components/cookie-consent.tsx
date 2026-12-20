import { strings } from '@/lib/funnel-copy';
import { A, useLocation } from '@solidjs/router';
import { createContext, createEffect, createMemo, createSignal, onCleanup, onMount, Show, useContext, type ParentProps } from 'solid-js';
import { getRequestEvent } from 'solid-js/web';
import { ids } from '@sylphx/sdk';
import { createSignalBrowser, detectSignalRegion, resolveEffectiveConsent, type SignalConsent } from '@sylphx/sdk/signal';
import { analyticsPath, behavioralParameters, type BehavioralEvent, clearGoogleCookies, configureGoogleAds, isPricingPage, startGoogle, stopGoogle, track, trackBehavioral, updateGoogleConsent } from '@/lib/analytics';
import { consentKey, savedSignalChoice, signalChoiceKey, signalChoices, signalStorage, type Choice } from '@/lib/consent';
import { canonicalOrigin } from '@/lib/app-origin';
import { localeFromPath } from '@/lib/marketing-locale';
import { fullAdConsent } from '@/lib/google-ads';
import { checkoutParameters } from '@/lib/funnel';
import type { EntrySurface } from '@/lib/entry-surface';
import { parseSignupSignal, signupCookie, type SignupSignal } from '@/lib/signup';
import { clearExportDedupe } from '@/lib/export-dedupe';

type SignalBrowser = ReturnType<typeof createSignalBrowser>;
const CookieContext = createContext<{
  campaignSearch: () => string;
  purchaseAds: () => ReturnType<typeof configureGoogleAds>;
  open: (from: HTMLButtonElement) => void;
  checkoutTouch: () => unknown;
  adsAllowed: () => boolean;
  analyticsAllowed: () => boolean;
  beginCheckout: (currency: string, entrySurface: EntrySurface, checkoutIntent: string) => Promise<void>;
  trackBehavioral: (...event: BehavioralEvent) => void;
  trackDocsExported: (receipt: string) => void;
}>();

function migrateChoice() {
  const legacy = localStorage.getItem(consentKey);
  if (legacy !== null && localStorage.getItem(signalChoiceKey) === null) {
    // Existing decisions must not revert to regional defaults on upgrade.
    localStorage.setItem(signalChoiceKey, savedSignalChoice(legacy) ?? 'denied');
  }
}

function hasChoice() {
  try { return localStorage.getItem(signalChoiceKey) !== null; } catch { return false; }
}

function writeMeasurementCookie(name: string, value: string, age: number) {
  try {
    document.cookie = name + '=' + value + '; Path=/; Max-Age=' + age + '; SameSite=Lax' + (location.protocol === 'https:' ? '; Secure' : '');
  } catch { /* unavailable cookie storage never blocks checkout */ }
}

function takeSignup() {
  const prefix = signupCookie + '=';
  try {
    const read = () => document.cookie.split(';').map(cookie => cookie.trim()).find(cookie => cookie.startsWith(prefix));
    const cookie = read();
    if (!cookie) return;
    writeMeasurementCookie(signupCookie, '', 0);
    // Do not emit if the browser didn't clear the signal.
    if (!read()) return parseSignupSignal(cookie.slice(prefix.length));
  } catch { /* unavailable storage should not block the landing page */ }
}

export function CookieConsent(props: ParentProps) {
  const route = useLocation();
  const t = () => strings[localeFromPath(route.pathname)];
  const zh = () => localeFromPath(route.pathname) === 'zh-TW';
  const [browser, setBrowser] = createSignal<SignalBrowser>();
  const [changed, setChanged] = createSignal(0);
  const [strict, setStrict] = createSignal(false);
  const [gpc, setGpc] = createSignal(import.meta.env.SSR &&
    resolveEffectiveConsent({storedChoice:'granted'}, getRequestEvent()?.request.headers).analytics_storage === 'denied');
  const [manual, setManual] = createSignal(false);
  const [ads, setAds] = createSignal<ReturnType<typeof configureGoogleAds>>();
  let active: SignalConsent | undefined;
  let lastPath: string | undefined;
  let lastSignalPath: string | undefined;
  let signalVisit = 0;
  let signalRunId: string | undefined;
  // In-memory namespace plus logical milestone (no identifiers from Auth/URLs).
  const milestone = (key: string) => (signalRunId ??= ids.mint('evt').uuid()) + ':' + key;
  let pendingSignup: SignupSignal | undefined;
  let canReload = true;
  let trigger: HTMLButtonElement | undefined;
  let firstAction: HTMLButtonElement | undefined;
  const eligibleHost = () => location.origin === canonicalOrigin || ['localhost', '127.0.0.1'].includes(location.hostname);
  const visible = () => { changed(); return manual() || (strict() && !hasChoice()); };

  onMount(() => {
    stopGoogle();
    const headerGpc = document.documentElement.dataset.signalGpc === '1';
    const {signalApiOrigin, signalPublishableKey} = document.documentElement.dataset;
    const ingest = signalPublishableKey && signalApiOrigin ? {apiKey:signalPublishableKey, baseUrl:signalApiOrigin} : undefined;
    setGpc(resolveEffectiveConsent({storedChoice:'granted', gpc:headerGpc}).analytics_storage === 'denied');
    let disposed = false;
    let instance: SignalBrowser | undefined;
    const sync = (event: StorageEvent) => {
      if (event.key === signalChoiceKey || event.key === null) setChanged(value => value + 1);
    };
    const restore = (event: PageTransitionEvent) => {
      if (event.persisted) { stopGoogle(); location.reload(); }
    };
    window.addEventListener('storage', sync);
    window.addEventListener('pageshow', restore);
    onCleanup(() => {
      disposed = true;
      instance?.dispose();
      window.removeEventListener('storage', sync);
      window.removeEventListener('pageshow', restore);
    });
    const eligible = eligibleHost();
    void (eligible && !gpc() ? detectSignalRegion() : Promise.resolve(undefined)).then(region => {
      if (disposed) return;
      pendingSignup = takeSignup();
      setStrict(eligible && !gpc() && resolveEffectiveConsent({region}).analytics_storage === 'denied');
      let storageUsable = true;
      try {
        migrateChoice();
        if (rejected && !hasChoice()) localStorage.setItem(signalChoiceKey, 'denied');
      } catch { storageUsable = false; }
      instance = createSignalBrowser({
        region:region ?? 'XX', autocapture:false, gpc:headerGpc || !eligible || !storageUsable,
        storageKey:signalStorage, ingest, projectAttribution:touch => hasChoice() ? touch : {},
      });
      setBrowser(instance);
    });
  });

  createEffect(() => {
    const signal = browser();
    const pathname = route.pathname;
    changed();
    void route.search; // A search-only navigation can carry a new campaign touch.
    if (!signal) return;
    const effective = signal.getConsent();
    // Regional analytics does not opt a visitor into Ads or campaign storage.
    const consent = !hasChoice() && effective.analytics_storage === 'granted'
      ? resolveEffectiveConsent({storedChoice:'analytics_only'}) : effective;
    signal.capture();
    const allowed = consent.analytics_storage === 'granted';
    const adGranted = hasChoice() && fullAdConsent(consent, gpc());
    if (active && (!allowed || (fullAdConsent(active) && !fullAdConsent(consent)) || (ads() && !adGranted))) {
      setAds(undefined);
      stopGoogle();
      active = undefined;
      if (!allowed) clearExportDedupe();
      clearGoogleCookies(!allowed);
      // Executed tags may still own callbacks. Never send a denied-mode ping.
      if (canReload) location.reload();
      return;
    }
    if (!allowed) { lastSignalPath = undefined; pendingSignup = undefined; clearExportDedupe(); clearGoogleCookies(true); return; }
    if (!active) {
      if (consent.ad_storage === 'denied') clearGoogleCookies(false);
      startGoogle(consent, pathname);
      active = consent;
    } else if (!fullAdConsent(active) && adGranted) {
      // An explicit upgrade needs no reload: a payment return may already
      // have removed its session proof from the URL. Never update on denial.
      updateGoogleConsent(consent);
      active = consent;
    }
    if (adGranted && !ads()) {
      const configured = configureGoogleAds(consent, gpc());
      if (configured) setAds(configured);
    }
    if (hasChoice()) {
      const path = analyticsPath(pathname);
      // Until explicit opt-in, the current route stays in app state only.
      // Don't queue SDK pageView before grant: its promotion uses the raw URL.
      if (pathname !== lastSignalPath) {
        lastSignalPath = pathname;
        void signal.pageView(path);
        if (isPricingPage(pathname)) void signal.track({eventName:'pricing_view', eventId:milestone('pricing_view:' + ++signalVisit), properties:{path}});
      }
      if (pendingSignup) {
        track('sign_up', pathname, pendingSignup);
        void signal.track({eventName:'sign_up', eventId:milestone('sign_up'), properties:{...pendingSignup, path}});
      }
    } else lastSignalPath = undefined;
    pendingSignup = undefined;
    if (pathname !== lastPath) {
      lastPath = pathname;
      track('page_view', pathname);
      if (isPricingPage(pathname)) track('pricing_view', pathname);
    }
  });

  // Reserve the painted bar height, including wrapping and the safe-area inset.
  function reserveSpace(bar: HTMLElement) {
    const root = document.documentElement;
    const measure = () => root.style.setProperty('--cookie-space', Math.ceil(bar.getBoundingClientRect().height) + 'px');
    measure();
    const resize = new ResizeObserver(measure);
    resize.observe(bar);
    onCleanup(() => { resize.disconnect(); root.style.removeProperty('--cookie-space'); });
  }

  function choose(next: Choice) {
    const signal = browser();
    if (!signal) return;
    signal.setConsent(signalChoices[next]);
    // Preserve the Auth handoff and a rollback's ability to read the choice.
    const persisted = (() => {
      try {
        if (localStorage.getItem(signalChoiceKey) !== signalChoices[next]) return false;
        localStorage.setItem(consentKey, next);
        return true;
      } catch { return false; }
    })();
    canReload = persisted;
    if (!persisted) signal.setConsent('denied');
    if (next === 'reject' || !persisted) clearExportDedupe();
    writeMeasurementCookie(consentKey, persisted ? next : 'reject', 31_536_000);
    setChanged(value => value + 1);
    close();
  }
  function close() {
    setManual(false);
    trigger?.focus();
    trigger = undefined;
  }
  // Render the same UTM-only hrefs on the server and during hydration. Once
  // mounted, browser privacy signals and the explicit SDK choice take over.
  const rejected = (() => {
    try {
      const cookies = import.meta.env.SSR ? getRequestEvent()?.request.headers.get('cookie') ?? '' : document.cookie;
      return cookies.split(';').some(value => value.trim() === consentKey + '=reject');
    } catch { return true; }
  })();
  const campaignSearch = createMemo(() => {
    changed();
    if (gpc()) return '';
    const signal = browser();
    if (signal && hasChoice()) {
      const consent = signal.getConsent();
      if (consent.analytics_storage !== 'granted') return '';
      if (fullAdConsent(consent)) return route.search;
    } else if (rejected) return '';
    // Anonymous navigation is URL-only. Never restore click IDs on a later grant.
    const labels = new URLSearchParams();
    for (const [key, value] of new URLSearchParams(route.search)) {
      if (key.startsWith('utm_')) labels.append(key, value);
    }
    return labels.toString();
  });
  const context = {
    purchaseAds() {
      changed();
      return hasChoice() && fullAdConsent(browser()?.getConsent(), gpc()) ? ads() : undefined;
    },
    campaignSearch,
    open(from: HTMLButtonElement) {
      trigger = from;
      setManual(true);
      queueMicrotask(() => firstAction?.focus());
    },
    adsAllowed: () => hasChoice() && fullAdConsent(browser()?.getConsent(), gpc()),
    checkoutTouch() {
      const signal = browser();
      return hasChoice() && signal?.getConsent().analytics_storage === 'granted' ? signal.capture() : undefined;
    },
    trackBehavioral(...event: BehavioralEvent) {
      const signal = browser();
      const consent = signal?.getConsent();
      if (!hasChoice() || consent?.analytics_storage !== 'granted') return;
      trackBehavioral(consent, route.pathname, ...event);
      const parameters = behavioralParameters(...event);
      if (parameters) void signal?.track({eventName:event[0], properties:{...parameters, path:analyticsPath(route.pathname)}});
    },
    trackDocsExported(receipt: string) {
      const signal = browser();
      const consent = signal?.getConsent();
      if (!receipt || !hasChoice() || consent?.analytics_storage !== 'granted') return;
      trackBehavioral(consent, route.pathname, 'docs_exported', {method:'clipboard'});
      const parameters = behavioralParameters('docs_exported', {method:'clipboard'});
      if (parameters) void signal?.track({eventName:'docs_exported', eventId:'docs_exported:' + receipt, properties:{...parameters, path:analyticsPath(route.pathname)}});
    },
    analyticsAllowed() {
      changed();
      return hasChoice() && browser()?.getConsent().analytics_storage === 'granted';
    },
    async beginCheckout(currency: string, entrySurface: EntrySurface, checkoutIntent: string) {
      if (!active || browser()?.getConsent().analytics_storage !== 'granted') return;
      const parameters = checkoutParameters(currency, entrySurface);
      if (!parameters) return;
      if (hasChoice()) {
        void browser()?.track({eventName:'begin_checkout', eventId:milestone('begin_checkout:' + checkoutIntent),
          properties:{...parameters, path:analyticsPath(route.pathname)}});
      }
      await new Promise<void>(resolve => {
        const done = () => { clearTimeout(timeout); resolve(); };
        const timeout = setTimeout(done, 250);
        if (!track('begin_checkout', route.pathname, {...parameters, event_callback: done, event_timeout: 250})) done();
      });
    },
  };
  return <CookieContext.Provider value={context}>{props.children}
    <Show when={visible()}>
      <aside ref={reserveSpace} class="cookie-panel" aria-labelledby="cookie-heading" onKeyDown={event => { if (manual() && event.key === 'Escape') close(); }}>
        <div class="cookie-row"><div class="cookie-summary"><h2 id="cookie-heading">{t().cookies}</h2>
          <p>{t().optional}<A href="/privacy" class="inline-link">{t().privacy}</A></p>
          {gpc() && <p>{zh() ? '已啟用全球隱私權控制（GPC）。選用追蹤維持關閉。' : 'Global Privacy Control is on. Optional tracking stays off.'}</p>}
        </div>
        <div class="cookie-actions">
          <button ref={firstAction} class="button" type="button" disabled={!browser()} onClick={() => choose('reject')}>{t().reject}</button>
          <button class="button" type="button" disabled={!browser()} onClick={() => choose('analytics')}>{t().analytics}</button>
          <button class="button" type="button" disabled={!browser()} onClick={() => choose('all')}>{t().allow}</button>
          {manual() && <button class="cookie-close" type="button" onClick={close}>{zh() ? '關閉，不變更設定' : 'Close without changing'}</button>}
        </div></div>
      </aside>
    </Show>
  </CookieContext.Provider>;
}

export function useCookieConsent() { return useContext(CookieContext)!; }
