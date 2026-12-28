import { expect } from '@playwright/test';
import { test } from './fixture-test';
import { fixtureApp, fixtureAuth } from './origins';

test.skip(!!process.env.PLAYWRIGHT_BASE_URL, 'Local Auth and Money only');

for (const [locale, currency, notice] of [
  ['en', 'USD', 'Checkout was closed. No changes were made to your plan.'],
  ['ja', 'JPY', '決済を中止しました。プランに変更はありません。'],
] as const) {
  test(`${locale} Money cancellation returns to the chosen offer without restarting checkout`, async ({ page }) => {
    const pricing = (locale === 'en' ? '' : '/' + locale) + '/pricing';
    const next = pricing + '?entry_surface=cli_pdf&currency=' + currency;
    const stack = page.locator('.checkout-stack');
    const consent = stack.getByRole('checkbox');
    const buy = stack.getByRole('button');
    const intents: string[] = [];
    page.on('request', req => {
      if (req.url() === fixtureApp + '/api/anymd/checkout') intents.push(req.postDataJSON().checkoutIntent);
    });
    await page.route('https://checkout.stripe.com/**', route => route.fulfill({ body: 'Fixture checkout' }));
    await page.goto(next);
    await stack.locator('a.button').click();
    await page.locator('a[href^="/api/auth/google"]').click();
    await expect(page).toHaveURL(next);
    await consent.check();
    const price = await stack.locator('.price').innerText();
    await buy.click();
    await page.waitForURL('https://checkout.stripe.com/**');
    const checkout = await (await page.request.get(fixtureAuth + '/test/checkout?intent=' + intents[0])).json();
    expect(checkout).toMatchObject({
      currency_code: currency, line_items: [{price:'anymd_pro', quantity:1}], metadata: {entry_surface:'cli_pdf'},
      cancel_url: `${fixtureApp}${pricing}?checkout=cancelled&currency=${currency}&entry_surface=cli_pdf`,
    });
    await page.goto(checkout.cancel_url);
    await expect(page.locator('.notice[role=status]')).toHaveText(notice);
    await expect(stack.locator('.price')).toHaveText(price);
    await expect(stack.getByRole('combobox')).toHaveValue(currency);
    await expect(consent).not.toBeChecked();
    await expect(buy).toBeDisabled();
    expect(intents).toHaveLength(1);
  });
}
