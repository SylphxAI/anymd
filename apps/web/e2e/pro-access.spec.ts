import { expect, type Page } from '@playwright/test';
import { createHash, randomBytes } from 'node:crypto';
import { test } from './fixture-test';
import { fixtureApp, fixtureAuth, fixtureMoneyParent } from './origins';

test.skip(Boolean(process.env.PLAYWRIGHT_BASE_URL), 'Requires loopback Auth, Money and Signal');

type State = 'free' | 'owner' | 'unavailable' | 'mismatch';
const checkout = '/api/anymd/checkout';
const buy = (page: Page) => page.getByRole('button', {name:'Continue to secure checkout'});
async function signIn(page: Page, initial: State) {
  const account = fixtureAuth + '/test/pro?id=' + randomBytes(12).toString('hex');
  const set = async (state: State) => (await page.request.post(account + '&state=' + state, {failOnStatusCode:true})).json();
  const inspect = async () => (await page.request.get(account, {failOnStatusCode:true})).json();
  const {session} = await set(initial);
  await page.context().addCookies([{name:'anymd_session', value:session, url:fixtureApp}]);
  return {set, inspect};
}

async function pricing(page: Page, initial: State, choice = 'Allow analytics & ads') {
  const scenario = await signIn(page, initial);
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.pathname === '/cdn-cgi/trace') return route.fulfill({body:'loc=DE\n'});
    if (url.origin === fixtureApp) return route.continue();
    if (url.origin === 'https://checkout.stripe.com') return route.fulfill({body:'Hosted checkout fixture'});
    return route.abort();
  });
  await page.goto('/pricing?currency=EUR&gclid=Click_1');
  await page.getByRole('button', {name:choice}).click();
  return scenario;
}

async function noPurchaseControls(page: Page) {
  await expect(page.getByRole('checkbox')).toHaveCount(0);
  await expect(buy(page)).toHaveCount(0);
}

async function owner(page: Page) {
  const link = page.getByRole('link', {name:'Use Anymd Pro'});
  await expect(link).toBeVisible();
  await expect(link).toHaveAttribute('href', '/dashboard');
  await noPurchaseControls(page);
  await link.click();
  await expect(page.getByRole('heading', {name:'Anymd Pro', exact:true})).toBeVisible();
  await expect(page.getByText('anymd login', {exact:true})).toBeVisible();
  await expect(page.getByRole('link', {name:'Upgrade to Anymd Pro'})).toHaveCount(0);
}

async function effects(page: Page, intent: string) {
  const id = 'chk-' + intent.slice(8, 32);
  const read = async (path: string) => (await page.request.get(fixtureAuth + '/test/' + path, {failOnStatusCode:true})).json();
  const events = (key: string) => read('checkout-batches?event=' + createHash('sha256').update('anymd:' + key).digest('hex'));
  return Promise.all([read('bindings?id=' + id), events('checkout_started:' + id), events('checkout_failed:' + intent),
    events('purchase_completed:' + fixtureMoneyParent + '/checkout_sessions/' + id)]);
}

for (const state of ['owner', 'unavailable', 'mismatch'] as const) {
  test(`${state}: pricing and direct checkout refuse purchase even with full consent`, async ({page}) => {
    const {set, inspect} = await pricing(page, state);
    const retry = page.getByRole('button', {name:'Try again'});
    if (state === 'owner') await owner(page);
    else {
      await expect(retry).toBeVisible();
      await noPurchaseControls(page);
    }
    const {reads} = await inspect();
    expect(reads).toBeGreaterThan(0);
    const checkoutIntent = randomBytes(32).toString('hex');
    const response = await page.request.post(checkout, {headers:{Origin:fixtureApp}, maxRedirects:0, data:{
      sessionRef:(await (await page.request.get('/api/auth/session')).json()).user.sessionRef, currency:'EUR', consent:true, checkoutIntent, entrySurface:'pricing', analyticsGranted:true, adsGranted:true,
      attribution:{gclid:'Click_1', firstSeenAt:{gclid:Date.now()}},
    }});
    const body = await response.json();
    expect(body).not.toHaveProperty('url');
    expect((await inspect()).reads).toBeGreaterThan(reads);
    if (state === 'owner') {
      expect(response.status()).toBe(409);
      expect(body.code).toBe('already_pro');
    } else {
      expect(response.status()).toBeGreaterThanOrEqual(400);
      expect(body.code).not.toBe('already_pro');
      await set('owner');
      await retry.click();
      await owner(page);
    }
    expect((await inspect()).attempts).toEqual([]);
    expect(await effects(page, checkoutIntent)).toEqual([[], [], [], []]);
  });
}

test('a stale free page cannot start another checkout after Pro is granted', async ({page}) => {
  const {set, inspect} = await pricing(page, 'free');
  await page.getByRole('checkbox').check();
  await set('owner');
  const pending = page.waitForResponse(fixtureApp + checkout);
  await buy(page).click();
  const response = await pending;
  expect(response.status()).toBe(409);
  expect(await response.json()).toMatchObject({code:'already_pro'});
  await owner(page);
  expect((await inspect()).attempts).toEqual([]);
  expect(await effects(page, response.request().postDataJSON().checkoutIntent)).toEqual([[], [], [], []]);
});

test('a different free account cannot inherit a pending purchase', async ({page}) => {
  const original = await pricing(page, 'free');
  await page.getByRole('checkbox').check();
  const other = await signIn(page, 'free');
  const pending = page.waitForResponse(fixtureApp + checkout);
  await buy(page).click();
  const response = await pending;
  expect(response.status()).toBe(409);
  expect(await response.json()).toMatchObject({code:'session_changed'});
  await expect(page.getByRole('button', {name:'Try again'})).toBeVisible();
  await noPurchaseControls(page);
  for (const account of [original, other]) expect((await account.inspect()).attempts).toEqual([]);
  expect(await effects(page, response.request().postDataJSON().checkoutIntent)).toEqual([[], [], [], []]);
});

for (const choice of ['Allow analytics & ads', 'Reject optional']) {
  test(`${choice}: free account must accept terms for the selected currency before hosted checkout`, async ({page}) => {
    const {inspect} = await pricing(page, 'free', choice);
    const terms = page.getByRole('checkbox');
    await terms.check();
    await expect(buy(page)).toBeEnabled();
    await page.getByLabel('Billing currency').selectOption('JPY');
    await expect(terms).not.toBeChecked();
    await expect(buy(page)).toBeDisabled();
    expect((await inspect()).attempts).toEqual([]);
    await terms.check();
    const pending = page.waitForResponse(fixtureApp + checkout);
    await buy(page).click();
    const response = await pending;
    expect(response.ok()).toBe(true);
    await expect(page).toHaveURL('https://checkout.stripe.com/c/pay/cs_test_Fixture123');
    expect((await inspect()).attempts).toMatchObject([{currency_code:'JPY', consent_collection:{terms_required:true}}]);
    const {checkoutIntent} = response.request().postDataJSON();
    if (choice === 'Reject optional') expect(await effects(page, checkoutIntent)).toEqual([[], [], [], []]);
    else await expect.poll(() => effects(page, checkoutIntent)).toMatchObject([[{gclid:'Click_1'}], [{event_name:'checkout_started'}], [], []]);
  });
}
