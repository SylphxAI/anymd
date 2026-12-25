import assert from 'node:assert/strict';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import type { AddressInfo, Socket } from 'node:net';
import { test, type TestContext } from 'node:test';
// @ts-expect-error The Bun test loader is not part of the web app's Node types.
import { mock } from 'bun:test';

type RecordedCall = {
  origin: string;
  url: string;
  method: string;
  headers: Record<string, string | string[] | undefined>;
};

async function startServer(
  handler: (call: RecordedCall, req: IncomingMessage, res: ServerResponse) => void | Promise<void>,
) {
  const sockets = new Set<Socket>();
  let origin = '';
  const server = createServer((req, res) => {
    const call: RecordedCall = {
      origin,
      url: origin + (req.url ?? '/'),
      method: req.method ?? 'GET',
      headers: req.headers,
    };
    void handler(call, req, res);
  });
  server.on('connection', (socket) => {
    sockets.add(socket);
    socket.on('close', () => sockets.delete(socket));
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return {
    origin,
    close: async () => {
      for (const socket of sockets) socket.destroy();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    },
  };
}

// Use the same generated-module fixture as purchase-conversion.test.ts, backed by loopback HTTP.
const productionMoney = {
  origin: 'http://127.0.0.1:1',
  parent: 'orgs/org_prod/projects/prj_prod/envs/env_prod',
  pk: 'unused',
};
mock.module('./money-production.generated', () => ({ productionMoney }));

const liveKey = ['sylphx', 'sk', 'live', 'fixture'].join('_');
const testKey = ['sylphx', 'sk', 'test', 'fixture'].join('_');
const testParent = 'orgs/org_test/projects/prj_test/envs/env_test';
const settings = {
  ANYMD_MONEY_MODE: 'live',
  SYLPHX_MONEY_API_KEY: liveKey,
  ANYMD_MONEY_TEST_API_KEY: testKey,
  ANYMD_MONEY_TEST_PARENT: testParent,
  ANYMD_MONEY_TEST_URL: 'http://127.0.0.1:1',
};

function sendJson(res: ServerResponse, status: number, body: unknown) {
  res.writeHead(status, { 'content-type': 'application/json' });
  res.end(JSON.stringify(body));
}

async function setup(
  t: TestContext,
  upstream: (call: RecordedCall, req: IncomingMessage, res: ServerResponse) => void | Promise<void>,
) {
  const { GET } = await import('../routes/api/health');
  const original = { ...process.env };
  const originalNow = performance.now;
  const calls: RecordedCall[] = [];
  let now = 0;
  const handle = (call: RecordedCall, req: IncomingMessage, res: ServerResponse) => {
    calls.push(call);
    return upstream(call, req, res);
  };
  const prodServer = await startServer(handle);
  const testServer = await startServer(handle);
  productionMoney.origin = prodServer.origin;
  settings.ANYMD_MONEY_TEST_URL = testServer.origin;
  performance.now = () => now;
  t.after(async () => {
    for (const key of Object.keys(settings)) {
      if (original[key] === undefined) delete process.env[key];
      else process.env[key] = original[key];
    }
    performance.now = originalNow;
    await testServer.close();
    await prodServer.close();
  });
  // Clear the process cache through its unconfigured path before each test.
  delete process.env.SYLPHX_MONEY_API_KEY;
  process.env.ANYMD_MONEY_MODE = 'live';
  assert.equal((await (await GET()).json()).money, 'unconfigured');
  Object.assign(process.env, settings);
  return {
    calls,
    testOrigin: testServer.origin,
    advance: (ms: number) => {
      now += ms;
    },
    async expectHealth(money: 'ok' | 'error' | 'unconfigured') {
      const response = await GET();
      assert.equal(response.status, 200);
      assert.equal(response.headers.get('cache-control'), 'private, no-store');
      assert.deepEqual([...response.headers.keys()], ['cache-control', 'content-type']);
      assert.deepEqual(await response.json(), { status: 'ok', service: 'anymd-web', money });
    },
  };
}

test('health does not probe with absent or wrong-mode credentials or invalid preview config', async (t) => {
  const { calls, expectHealth } = await setup(t, (_c, _req, res) =>
    sendJson(res, 200, { env: productionMoney.parent }),
  );
  delete process.env.SYLPHX_MONEY_API_KEY;
  await expectHealth('unconfigured'); // Live never falls back to the valid preview binding.
  process.env.SYLPHX_MONEY_API_KEY = testKey;
  await expectHealth('unconfigured');
  delete process.env.ANYMD_MONEY_MODE;
  process.env.SYLPHX_MONEY_API_KEY = liveKey;
  process.env.ANYMD_MONEY_TEST_API_KEY = liveKey;
  await expectHealth('unconfigured');
  process.env.ANYMD_MONEY_TEST_API_KEY = testKey;
  process.env.ANYMD_MONEY_TEST_PARENT = 'orgs/org_test';
  await expectHealth('unconfigured');
  process.env.ANYMD_MONEY_TEST_PARENT = testParent;
  for (const url of ['invalid URL', 'http://money.example.invalid', 'file:///local']) {
    process.env.ANYMD_MONEY_TEST_URL = url;
    await expectHealth('unconfigured');
  }
  assert.equal(calls.length, 0);
});

test('health checks the live Money identity using a read-only bearer request', async (t) => {
  const { calls, expectHealth } = await setup(t, (_c, _req, res) =>
    sendJson(res, 200, { env: '/' + productionMoney.parent + '//', key: liveKey }),
  );
  process.env.SYLPHX_MONEY_API_KEY = ' ' + liveKey + ' ';
  await expectHealth('ok');
  assert.equal(calls.length, 1);
  const [request] = calls;
  assert.equal(request.url, productionMoney.origin + '/v1/whoami');
  assert.equal(request.method, 'GET');
  assert.equal(request.headers.accept, 'application/json');
  assert.equal(request.headers.authorization, 'Bearer ' + liveKey);
});

test('preview probes its test key and switches targets when changed, or defaults to the Money origin', async (t) => {
  const { calls, testOrigin, expectHealth } = await setup(t, (_c, _req, res) =>
    sendJson(res, 200, { env: testParent }),
  );
  const altServer = await startServer((call, _req, res) => {
    calls.push(call);
    sendJson(res, 200, { env: testParent });
  });
  t.after(() => altServer.close());
  process.env.ANYMD_MONEY_MODE = 'preview';
  process.env.ANYMD_MONEY_TEST_URL = testOrigin + '/unused';
  await expectHealth('ok');
  process.env.ANYMD_MONEY_TEST_URL = altServer.origin;
  await expectHealth('ok');
  delete process.env.ANYMD_MONEY_TEST_URL;
  await expectHealth('ok');
  process.env.ANYMD_MONEY_TEST_PARENT = 'orgs/org_test/projects/prj_test/envs/env_other';
  await expectHealth('error');
  assert.deepEqual(
    calls.map((request) => request.url),
    [testOrigin, altServer.origin, productionMoney.origin, productionMoney.origin].map(
      (origin) => origin + '/v1/whoami',
    ),
  );
  assert.ok(calls.every((request) => request.headers.authorization === 'Bearer ' + testKey));
});

test('concurrent refreshes coalesce and the success TTL starts on completion', async (t) => {
  const pending = Promise.withResolvers<void>();
  let attempt = 0;
  const { calls, advance, expectHealth } = await setup(t, async (_c, _req, res) => {
    attempt++;
    if (attempt === 1) {
      await pending.promise;
      sendJson(res, 200, { env: productionMoney.parent });
      return;
    }
    sendJson(res, 500, { env: productionMoney.parent });
  });
  const concurrent = Array.from({ length: 8 }, () => expectHealth('ok'));
  // Yield once so the single outgoing HTTP request reaches the loopback server.
  await new Promise((resolve) => setTimeout(resolve, 25));
  assert.equal(calls.length, 1);
  advance(1_000);
  pending.resolve();
  await Promise.all(concurrent);
  advance(59_999);
  await expectHealth('ok');
  assert.equal(calls.length, 1);
  advance(1);
  // A new HTTP request is required at the exact expiry.
  await expectHealth('error');
  assert.equal(calls.length, 2);
});

test('a key change cannot coalesce with or reuse the old key’s result', async (t) => {
  const oldProbe = Promise.withResolvers<void>();
  const { calls, expectHealth } = await setup(t, async (call, _req, res) => {
    if (call.headers.authorization === 'Bearer ' + liveKey) {
      await oldProbe.promise;
      res.writeHead(401);
      res.end();
      return;
    }
    sendJson(res, 200, { env: productionMoney.parent });
  });
  const oldRequest = expectHealth('error');
  process.env.SYLPHX_MONEY_API_KEY = liveKey + 'rotated';
  await expectHealth('ok');
  oldProbe.resolve();
  await oldRequest;
  await expectHealth('ok');
  assert.equal(calls.length, 2);
  delete process.env.SYLPHX_MONEY_API_KEY;
  await expectHealth('unconfigured');
  process.env.SYLPHX_MONEY_API_KEY = liveKey + 'rotated';
  await expectHealth('ok');
  assert.equal(calls.length, 3);
});

test('error is cached for 15 seconds before recovery', async (t) => {
  let available = false;
  const { calls, advance, expectHealth } = await setup(t, (_c, _req, res) =>
    sendJson(res, available ? 200 : 500, { env: productionMoney.parent, private: liveKey }),
  );
  await expectHealth('error');
  available = true;
  advance(14_999);
  await expectHealth('error');
  assert.equal(calls.length, 1);
  advance(1);
  await expectHealth('ok');
  assert.equal(calls.length, 2);
});

test('refusal, malformed JSON, and invalid binding never leak upstream details', async (t) => {
  const invalid: Array<(req: IncomingMessage, res: ServerResponse) => void> = [
    (_req, res) => sendJson(res, 401, { env: productionMoney.parent, secret: liveKey }),
    (_req, res) => sendJson(res, 500, { env: productionMoney.parent }),
    (_req, res) => {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end('{' + liveKey);
    },
    (_req, res) => {
      res.writeHead(204);
      res.end();
    },
    (_req, res) => sendJson(res, 200, null),
    (_req, res) => sendJson(res, 200, {}),
    (_req, res) => sendJson(res, 200, { env: 42 }),
    (_req, res) => sendJson(res, 200, { env: '' }),
    (_req, res) => sendJson(res, 200, { env: '//' }),
    (_req, res) => sendJson(res, 200, { env: ' /' + productionMoney.parent }),
    (_req, res) => sendJson(res, 200, { env: testParent }),
    (_req, res) => {
      // Truncated body triggers a real transport failure without idempotent pre-header GET retry.
      res.writeHead(200, { 'content-type': 'application/json', 'content-length': '64' });
      res.write('{"env":');
      res.socket?.destroy();
    },
  ];
  let caseIndex = 0;
  const { calls, advance, expectHealth } = await setup(t, (_c, req, res) =>
    invalid[caseIndex++]?.(req, res),
  );
  for (const _ of invalid) {
    await expectHealth('error');
    advance(15_000);
  }
  assert.equal(calls.length, invalid.length);
});

for (const phase of ['headers', 'body'] as const) {
  test('the same 2 second deadline covers stalled ' + phase, async (t) => {
    let clientClosed = false;
    const { calls, expectHealth } = await setup(t, (_c, _req, res) => {
      res.once('close', () => {
        if (!res.writableEnded) clientClosed = true;
      });
      if (phase === 'body') {
        res.writeHead(200, { 'content-type': 'application/json' });
        res.write('{"env":');
      }
    });
    const started = Date.now();
    await expectHealth('error');
    const elapsed = Date.now() - started;
    if (!clientClosed) await new Promise((resolve) => setTimeout(resolve, 50));
    assert.ok(elapsed >= 1_900 && elapsed < 5_000, `unexpected timeout duration ${elapsed}ms`);
    assert.equal(clientClosed, true);
    assert.equal(calls.length, 1);
  });
}
