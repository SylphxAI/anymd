import { expect, type Page } from '@playwright/test';
import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from './fixture-test';
import { fixtureAdsId, fixtureAdsLabel, fixtureMoneyParent, fixturePublishable, fixtureSecret, fixtureTenant } from './origins';
const offerPinCookieName = 'anymd_offer_v1';

test.skip(Boolean(process.env.PLAYWRIGHT_BASE_URL), 'Requires isolated loopback LiveOps fixture');

const LIVEOPS_KEY = 'lvo_sk_fixture_e2e';
const LIVEOPS_SALT = 'fixture_liveops_salt_e2e_only';

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      server.close(() => {
        if (addr && typeof addr === 'object') resolve(addr.port);
        else reject(new Error('unable to allocate port'));
      });
    });
    server.on('error', reject);
  });
}

async function waitForHealth(page: Page, url: string) {
  for (let i = 0; i < 60; i++) {
    try {
      const res = await page.request.get(url);
      if (res.ok()) return;
    } catch { /* server still starting */ }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error('Timed out waiting for ' + url);
}

async function isolateBrowser(page: Page, region = 'DE') {
  await page.route('**/cdn-cgi/trace', (route) => route.fulfill({ body: 'loc=' + region + '\n' }));
  await page.route(
    (url) => /(?:^|\.)(?:googletagmanager|google-analytics|googleadservices|google|doubleclick)\.(?:com|net)$/.test(url.hostname),
    (route) => route.fulfill({ contentType: 'application/javascript', body: '' }),
  );
  await page.route('https://checkout.stripe.com/**', (route) => route.fulfill({ body: 'Hosted checkout fixture' }));
}

test.describe.serial('LiveOps offer emphasis across sign-in', () => {
  let certDir = '';
  let authProc: ChildProcess | undefined;
  let appProc: ChildProcess | undefined;
  let authOrigin = '';
  let appOrigin = '';

  test.beforeAll(async ({ browser }) => {
    const [authPort, appPort] = await Promise.all([freePort(), freePort()]);
    authOrigin = 'https://127.0.0.1:' + String(authPort);
    appOrigin = 'https://localhost:' + String(appPort);
    certDir = mkdtempSync(join(tmpdir(), 'anymd-liveops-e2e-'));
    const certPath = join(certDir, 'cert.pem');
    const keyPath = join(certDir, 'key.pem');
    execFileSync('openssl', [
      'req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '1',
      '-subj', '/CN=localhost', '-addext', 'subjectAltName=DNS:localhost,IP:127.0.0.1',
      '-keyout', keyPath, '-out', certPath,
    ], { stdio: 'ignore' });
    const tlsEnv = {
      NITRO_SSL_CERT: readFileSync(certPath, 'utf8'),
      NITRO_SSL_KEY: readFileSync(keyPath, 'utf8'),
      NODE_EXTRA_CA_CERTS: certPath,
    };
    authProc = spawn('bun', ['e2e/auth-fixture.ts'], {
      cwd: process.cwd(),
      stdio: 'ignore',
      env: {
        ...process.env,
        ...tlsEnv,
        ANYMD_FIXTURE_PORT: String(authPort),
        ANYMD_APP_ORIGIN: appOrigin,
        ANYMD_FIXTURE_ORIGIN: authOrigin,
        GROWTH_LIVEOPS_SERVER_KEY: LIVEOPS_KEY,
        GROWTH_LIVEOPS_SIGNING_SALT: LIVEOPS_SALT,
      },
    });
    appProc = spawn('node', ['.output/server/index.mjs'], {
      cwd: process.cwd(),
      stdio: 'ignore',
      env: {
        ...process.env,
        ...tlsEnv,
        HOST: '127.0.0.1',
        NITRO_HOST: '127.0.0.1',
        PORT: String(appPort),
        NITRO_PORT: String(appPort),
        ANYMD_APP_ORIGIN: appOrigin,
        SYLPHX_AUTH_URL: authOrigin,
        SYLPHX_API_URL: authOrigin,
        ANYMD_MONEY_TEST_URL: authOrigin,
        ANYMD_MONEY_TEST_PARENT: fixtureMoneyParent,
        ANYMD_MONEY_TEST_KEY: ['sylphx', 'pk', 'test', 'fixture'].join('_'),
        ANYMD_MONEY_TEST_API_KEY: ['sylphx', 'sk', 'test', 'fixture'].join('_'),
        SYLPHX_PUBLISHABLE_KEY: fixturePublishable,
        SYLPHX_AUTH_SECRET_KEY: fixtureSecret,
        SYLPHX_AUTH_ORGANIZATION_ID: fixtureTenant,
        ANYMD_GOOGLE_ADS_ID: fixtureAdsId,
        ANYMD_GOOGLE_ADS_PURCHASE_LABEL: fixtureAdsLabel,
        GROWTH_LIVEOPS_BASE_URL: authOrigin,
        GROWTH_LIVEOPS_SERVER_KEY: LIVEOPS_KEY,
        GROWTH_LIVEOPS_SIGNING_SALT: LIVEOPS_SALT,
      },
    });
    const probeCtx = await browser.newContext({ ignoreHTTPSErrors: true });
    const probePage = await probeCtx.newPage();
    try {
      await waitForHealth(probePage, authOrigin + '/health');
      await waitForHealth(probePage, appOrigin + '/api/health');
    } finally {
      await probeCtx.close();
    }
  });

  test.afterAll(async () => {
    appProc?.kill('SIGTERM');
    authProc?.kill('SIGTERM');
    if (certDir) rmSync(certDir, { recursive: true, force: true });
  });

  test('exhibited v7 offer survives mid-session update to v8 across sign-in and matches USD checkout', async ({ page }) => {
    await page.request.post(authOrigin + '/test/liveops-reset');
    await isolateBrowser(page);
    await page.goto(appOrigin + '/pricing?currency=USD');
    const response = page.waitForResponse(r => r.url() === appOrigin + '/api/anymd/liveops-offer');
    await page.getByRole('button', { name: 'Analytics only' }).click();
    const stack = page.locator('.checkout-stack');
    // The public distribution intentionally runs without the private Growth SDK.
    const sdk = '@sylphxai/growth/client';
    const installed = await import(sdk).then(() => true, (err) => {
      if (err.code === 'ERR_MODULE_NOT_FOUND' || err.code === 'MODULE_NOT_FOUND') return false;
      throw err;
    });
    if (!installed) {
      expect(await (await response).json()).toEqual({});
      await expect(stack.getByRole('heading')).toHaveCount(0);
      await expect(stack.getByRole('link', { name: 'Sign in to buy Pro' })).toBeVisible();
      expect(await (await page.request.get(authOrigin + '/test/liveops-exposures')).json()).toEqual([]);
      return;
    }
    await stack.scrollIntoViewIfNeeded();
    await expect(stack).toHaveAttribute('data-offer-version', '7');
    await expect(stack.getByRole('heading', { name: 'PDF cite-check with exact page & bounding-box proof' })).toBeVisible();
    await expect.poll(async () => (await (await page.request.get(authOrigin + '/test/liveops-exposures')).json()).length).toBe(1);
    const exposuresBefore = await (await page.request.get(authOrigin + '/test/liveops-exposures')).json() as { manifest_version: number; subject_id: string }[];
    expect(exposuresBefore[0].manifest_version).toBe(7);
    const originalSubject = exposuresBefore[0].subject_id;

    // Update live manifest from v7 -> v8 before visitor signs in.
    await page.request.post(authOrigin + '/test/liveops-version', { data: { version: 8 } });
    await page.getByRole('link', { name: 'Sign in to buy Pro' }).click();
    await page.getByLabel('Email address').fill('test@example.invalid');
    await page.getByRole('button', { name: 'Continue', exact: true }).click();
    await page.getByLabel('6-digit code').fill('123456');
    await expect(page).toHaveURL(appOrigin + '/pricing?currency=USD');
    await stack.scrollIntoViewIfNeeded();
    await expect(stack).toHaveAttribute('data-offer-version', '7');
    await expect(stack.getByRole('heading', { name: 'PDF cite-check with exact page & bounding-box proof' })).toBeVisible();
    expect(await (await page.request.get(authOrigin + '/test/liveops-exposures')).json()).toHaveLength(1);

    const checkoutRes = page.waitForResponse((res) => new URL(res.url()).pathname === '/api/anymd/checkout');
    await page.getByRole('checkbox').check();
    await page.getByRole('button', { name: 'Continue to secure checkout' }).click();
    const { checkoutIntent } = (await checkoutRes).request().postDataJSON() as { checkoutIntent: string };
    await expect(page).toHaveURL(/^https:\/\/checkout\.stripe\.com/);
    const meta = await (await page.request.get(authOrigin + '/test/checkout-metadata?intent=' + checkoutIntent)).json();
    expect(meta).toEqual({
      entry_surface: 'pricing',
      liveops_product_slug: 'anymd',
      liveops_subject_id: originalSubject,
      liveops_manifest_version: '7',
    });

    // Currency mismatch (EUR checkout against USD pin) omits LiveOps attribution cleanly.
    const eurIntent = randomBytes(32).toString('hex');
    const eurRes = await page.request.post(appOrigin + '/api/anymd/checkout', {
      headers: { Origin: appOrigin },
      data: { currency: 'EUR', consent: true, analyticsGranted: true, checkoutIntent: eurIntent, entrySurface: 'pricing' },
    });
    expect(eurRes.ok()).toBe(true);
    const eurMeta = await (await page.request.get(authOrigin + '/test/checkout-metadata?intent=' + eurIntent)).json();
    expect(eurMeta).toEqual({ entry_surface: 'pricing' });
  });

  test('a decision below the fold is not a view and a rejected acknowledgement restores ordinary pricing', async ({ page }) => {
    await isolateBrowser(page);
    await page.setViewportSize({ width: 375, height: 280 });
    const offer = { variant: 'value_proof', manifestVersion: 7, render: 'fixture' };
    let views = 0;
    await page.route('**/api/anymd/liveops-offer', route => route.fulfill({ json: { offer } }));
    await page.route('**/api/anymd/liveops-presented', route => {
      expect(route.request().postDataJSON().offer).toEqual(offer);
      views++;
      return route.fulfill({ json: {} });
    });
    await page.goto(appOrigin + '/pricing?currency=USD');
    await page.getByRole('button', { name: 'Analytics only' }).click();
    const stack = page.locator('.checkout-stack');
    const proof = stack.getByRole('heading', { name: 'PDF cite-check with exact page & bounding-box proof' });
    await expect(proof).toBeAttached();
    await expect(proof).not.toBeInViewport();
    expect(views).toBe(0);
    await proof.scrollIntoViewIfNeeded();
    await expect(proof).toHaveCount(0);
    expect(views).toBe(1);
    expect(await stack.getAttribute('data-offer-version')).toBeNull();
    await expect(stack.getByRole('link', { name: 'Sign in to buy Pro' })).toBeVisible();
  });

  test('unexhibited routes, rejected consent, and Sec-GPC emit zero exposures, assignment, or click IDs', async ({ page, context }) => {
    await page.request.post(authOrigin + '/test/liveops-reset');
    await isolateBrowser(page);
    await page.goto(appOrigin + '/studio');
    await page.getByRole('button', { name: 'Analytics only' }).click();
    await expect(page.locator('.studio-controls button').first()).toBeEnabled();
    expect(await (await page.request.get(authOrigin + '/test/liveops-exposures')).json()).toEqual([]);

    // Rejected consent on pricing with click IDs emits zero exposures and zero pin cookies.
    const gpcPage = await context.newPage();
    await gpcPage.setExtraHTTPHeaders({ 'Sec-GPC': '1' });
    await isolateBrowser(gpcPage);
    await gpcPage.goto(appOrigin + '/pricing?currency=USD&gclid=Click_1&utm_source=test');
    await expect(gpcPage.locator('.checkout-stack')).toBeVisible();
    expect(await gpcPage.locator('.checkout-stack').getAttribute('data-offer-version')).toBeNull();
    const cookies = await context.cookies(appOrigin);
    expect(cookies.some((c) => c.name === offerPinCookieName)).toBe(false);
    expect(await (await gpcPage.request.get(authOrigin + '/test/liveops-exposures')).json()).toEqual([]);
    await gpcPage.getByRole('link', { name: 'Sign in to buy Pro' }).click();
    await gpcPage.getByLabel('Email address').fill('test@example.invalid');
    await gpcPage.getByRole('button', { name: 'Continue', exact: true }).click();
    await gpcPage.getByLabel('6-digit code').fill('123456');
    await expect(gpcPage).toHaveURL(/\/pricing/);
    const gpcIntent = randomBytes(32).toString('hex');
    const gpcCheckout = await gpcPage.request.post(appOrigin + '/api/anymd/checkout', {
      headers: { Origin: appOrigin, 'Sec-GPC': '1' },
      data: { currency: 'USD', consent: true, analyticsGranted: true, adsGranted: true, checkoutIntent: gpcIntent, entrySurface: 'pricing', attribution: { gclid: 'Click_1' } },
    });
    expect(gpcCheckout.ok()).toBe(true);
    expect(await (await gpcPage.request.get(authOrigin + '/test/checkout-metadata?intent=' + gpcIntent)).json()).toEqual({ entry_surface: 'pricing' });
    const checkoutId = 'chk-' + gpcIntent.slice(8, 32);
    expect(await (await gpcPage.request.get(authOrigin + '/test/bindings?id=' + checkoutId)).json()).toEqual([]);
    await gpcPage.close();
  });
});
