import { expect, test } from '@playwright/test';

const canonical = 'https://anymd.sylphx.com/pricing';
const cases = [
  ['', 'USD', '$0', '$29', 29],
  ['?currency=EUR', 'EUR', '€0', '€26.99', 26.99],
  ['?currency=HKD', 'HKD', 'HK$0', 'HK$229', 229],
  ['?currency=JPY', 'JPY', '¥0', '¥4,639', 4639],
  ['?currency=QQQ', 'USD', '$0', '$29', 29],
  ['?currency=EUR&currency=JPY', 'USD', '$0', '$29', 29],
] as const;

test.describe('server-rendered currency', () => {
  test.use({ javaScriptEnabled: false, locale: 'fr-FR' });
  test('offers, select, FAQ and a single canonical match the requested currency without JavaScript', async ({ page }) => {
    for (const [search, code, free, pro, amount] of cases) {
      const res = await page.goto('/pricing' + search);
      expect(res?.ok(), search).toBe(true);
      const html = await res!.text();
      expect(html.match(/<head(?:\s[^>]*)?>/gi)).toHaveLength(1);
      expect(html.match(/rel="canonical"/g)).toHaveLength(1);
      await expect(page.locator('head link[rel="canonical"]')).toHaveAttribute('href', canonical);
      await expect(page.getByLabel('Billing currency')).toHaveValue(code);
      await expect(page.locator('.price')).toHaveText([pro, free]);
      const graph = JSON.parse(await page.locator('script[type="application/ld+json"]').textContent() ?? '')['@graph'];
      expect(graph[0].offers).toMatchObject([{ price: 0, priceCurrency: code }, { price: amount, priceCurrency: code }]);
      await expect(page.locator('.faq-list dd').first()).toHaveText(graph[1].mainEntity[0].acceptedAnswer.text);
      expect(graph[1].mainEntity[0].acceptedAnswer.text).toContain(pro);
    }
    const account = await page.goto('/account');
    expect((await account?.text())?.match(/<head(?:\s[^>]*)?>/gi)).toHaveLength(1);
    await expect(page.locator('head meta[name="robots"]')).toHaveAttribute('content', 'noindex');
  });
});

test.describe('localized checkout', () => {
  test.use({ locale: 'fr-FR' });
  test('localizes after hydration and keeps the currency across selection, history, reload and sign-in', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.addInitScript(() => localStorage.setItem('anymd.cookie-settings.v1', 'reject'));
    await page.goto('/pricing?currency=EUR&entry_surface=cli_pdf&checkout=cancelled#g');
    const plans = page.locator('.price');
    await expect(plans).toHaveText(['26,99 €', '0 €']);
    await expect(page.locator('.faq-list dd').first()).toContainText('26,99 €');
    const currency = page.getByLabel('Billing currency');
    await currency.selectOption('JPY');
    await expect(page).toHaveURL('/pricing?currency=JPY&entry_surface=cli_pdf&checkout=cancelled#g');
    await expect(plans).toHaveText(['4 639 JPY', '0 JPY']);
    const signIn = page.getByRole('link', { name: 'Sign in to buy Pro' });
    const href = '/sign-in?next=' + encodeURIComponent('/pricing?entry_surface=cli_pdf&currency=JPY');
    await expect(signIn).toHaveAttribute('href', href);
    await expect(page.locator('.site-header').getByRole('link', {name:'Sign in', exact:true})).toHaveAttribute('href', href);
    await page.goBack();
    await expect(currency).toHaveValue('EUR');
    await expect(plans).toHaveText(['26,99 €', '0 €']);
    await page.goForward();
    await expect(currency).toHaveValue('JPY');
    await page.reload();
    await expect(currency).toHaveValue('JPY');
    await expect(plans).toHaveText(['4 639 JPY', '0 JPY']);
    expect(errors).toEqual([]);
  });
});

for (const prefix of ['', '/zh-TW']) {
  test(prefix + '/pricing keeps the currency in sync with sign-in during hydration', async ({ page }) => {
    const client = Promise.withResolvers<void>();
    await page.route('**/_build/assets/entry-client-*.js', async route => {
      await client.promise;
      await route.continue();
    });
    const currency = page.locator('.checkout-stack select');
    const buy = page.locator('.checkout-stack a.button-primary');
    try {
      await page.goto(prefix + '/pricing?currency=EUR', { waitUntil: 'commit' });
      await expect(currency).toBeDisabled();
      await expect(currency).toHaveValue('EUR');
      await expect(buy).toHaveAttribute('href', /currency%3DEUR/);
    } finally {
      client.resolve();
    }
    await expect(currency).toBeEnabled();
    await currency.selectOption('JPY');
    await expect(page).toHaveURL(prefix + '/pricing?currency=JPY');
    await expect(page.locator('.checkout-price .price')).toContainText('4,639');
    await expect(buy).toHaveAttribute('href', /currency%3DJPY/);
  });
}
