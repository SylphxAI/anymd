import { test, expect } from '@playwright/test';
import { locales } from '../src/lib/locale-registry';

for (const lang of locales) {
  const prefix = lang === 'en' ? '' : '/' + lang;
  test(lang + ' funnel preserves language, metadata and checkout', async ({page, request}) => {
    const errors: string[] = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
    await page.route('**/cdn-cgi/trace', route => route.fulfill({body:'loc=DE'}));
    for (const path of ['', '/docs', '/docs/cli', '/studio', '/pricing']) {
      const target = prefix + path || '/';
      const response = await page.goto(target + (path === '/pricing' ? '?currency=HKD' : ''));
      expect(response?.status()).toBe(200);
      expect(await response!.text()).toContain('<html lang="' + lang + '"');
      await expect(page.locator('.cookie-actions button').first()).toBeEnabled();
      await expect(page.locator('html')).toHaveAttribute('lang', lang);
      await expect(page.locator('.locale-options a')).toHaveCount(10);
      const canonical = 'https://anymd.sylphx.com' + target;
      await expect(page.locator('link[rel=canonical]')).toHaveAttribute('href', canonical);
      await expect(page.locator('head link[hreflang]')).toHaveCount(11);
      await expect(page.locator('meta[property="og:url"]')).toHaveAttribute('content', canonical);
      const schema = JSON.parse(await page.locator('script[type="application/ld+json"]').innerText());
      expect(schema['@graph'][0].inLanguage).toBe(lang);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), target).toBe(true);
    }
    const next = prefix + '/pricing?' + (prefix ? 'entry_surface=pricing&' : '') + 'currency=HKD';
    const suffix = '?next=' + encodeURIComponent(next);
    const buy = page.locator('.checkout-stack a.button-primary');
    await expect(buy).toHaveAttribute('href', prefix + '/sign-in' + suffix);
    await buy.click();
    await expect(page.locator('a[href^="/api/auth/google"]')).toHaveAttribute('href', '/api/auth/google' + suffix);
    await expect(page.locator('html')).toHaveAttribute('lang', lang);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    expect(errors).toEqual([]);
    const missing = await request.get(prefix + '/docs/missing-locale-test');
    expect(missing.status()).toBe(404);
    expect(await missing.text()).toContain('<html lang="' + lang + '"');
  });
}
