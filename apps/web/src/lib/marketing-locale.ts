import { buildHreflangs } from '@sylphx/solid-web/locale';
import { canonicalOrigin } from './app-origin';
import { isCurrency } from './catalog';
import { checkoutSurface } from './funnel';
import { safeNext } from './safe-next';

import { basePath, localeFromPath, locales, type Locale } from './locale-registry';
export { localeFromPath, locales, type Locale };

const isTranslated = (path: string) => ['/', '/pricing', '/studio', '/sign-in'].includes(path) || /^\/docs(?:\/|$)/.test(path);

// Keep known page destinations finite for the static anchor guard.
export type LocalPage<P extends '/pricing' | '/sign-in'> = P | `/${Exclude<Locale, 'en'>}${P}`;
export function localizedPath<P extends '/pricing' | '/sign-in'>(path: P, locale: Locale): LocalPage<P>;
export function localizedPath(path: string, locale: Locale): string;
export function localizedPath(path: string, locale: Locale) {
  const clean = basePath(path);
  return locale !== 'en' && isTranslated(clean) ? '/' + locale + (clean === '/' ? '' : clean) : clean;
}

// Only decorate unprefixed site links. Explicit switches (including to English)
// and external URLs must keep their own destination.
export function localHref(href: string, locale: Locale) {
  if (!href.startsWith('/') || href.startsWith('//') || localeFromPath(href) !== 'en') return href;
  const path = href.split(/[?#]/, 1)[0];
  return isTranslated(path) ? localizedPath(path, locale) + href.slice(path.length) : href;
}

export function pageLinks(path: string, locale: Locale) {
  const en = localizedPath(path, 'en');
  return {
    canonical: canonicalOrigin + localizedPath(en, locale),
    alternates: Object.entries(buildHreflangs(en, isTranslated(en) ? locales : ['en']))
      .map(([lang, route]) => ({ lang, href: canonicalOrigin + route })),
  };
}

export function languageSwitchTarget(path: string, locale: Locale) {
  const en = localizedPath(path, 'en');
  const page = en === '/pro' ? '/pricing' : en;
  return isTranslated(page) ? localizedPath(page, locale) : undefined;
}

function pricingQuery(pathname: string, search: string, includeDefaultSurface = false) {
  const params = new URLSearchParams();
  const surface = checkoutSurface(pathname, search);
  if (includeDefaultSurface || surface !== 'pricing') params.set('entry_surface', surface);
  const currencies = new URLSearchParams(search).getAll('currency');
  if (currencies.length === 1 && isCurrency(currencies[0])) params.set('currency', currencies[0]);
  return params.toString();
}

export function pricingSwitchQuery(search: string) {
  return pricingQuery('/pricing', search);
}

export function signInPath(locale: Locale) {
  return localizedPath('/sign-in', locale);
}

export function languageSwitchQuery(pathname: string, search: string, locale = localeFromPath(pathname)) {
  const target = languageSwitchTarget(pathname, 'en');
  if (target === '/sign-in' && new URLSearchParams(search).has('next')) {
    const next = signInReturnPath(pathname, search);
    const page = basePath(next);
    const suffix = next.slice(next.split(/[?#]/, 1)[0].length);
    return 'next=' + encodeURIComponent(isTranslated(page) ? localizedPath(page, locale) + suffix : next);
  }
  return target === '/pricing' ? pricingSwitchQuery(search) : '';
}

export function pricingReturnPath(pathname: string, search: string) {
  const locale = localeFromPath(pathname);
  const path = localizedPath('/pricing', locale);
  // Auth recognizes the localized return as a pricing signup via this surface.
  const query = pricingQuery(pathname, search, locale !== 'en');
  return query ? path + '?' + query : path;
}

export function signInReturnPath(pathname: string, search: string) {
  const page = localizedPath(pathname, 'en');
  if (page === '/sign-in') {
    const values = new URLSearchParams(search).getAll('next');
    return safeNext(values.length === 1 ? values[0] : undefined);
  }
  if (page === '/pricing') return pricingReturnPath(pathname, search);
  return pathname === '/' ? '/dashboard' : pathname;
}
