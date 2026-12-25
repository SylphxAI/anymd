import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { test } from 'node:test';
import { readSettledCheckout } from './money-http';

const parent = 'orgs/org_test/projects/prj_test/envs/env_test';
const name = parent + '/checkout_sessions/chk_good';
const sid = 'cs_live_fixture';

type Recorded = { method: string; path: string; auth: string | undefined; body: string };

async function withLoopbackMoney(
  reply: (call: Recorded, index: number) => { status: number; body: unknown },
  run: (money: { origin: string; parent: string; pk: string }, calls: Recorded[]) => Promise<void>,
) {
  const calls: Recorded[] = [];
  const server = createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on('data', chunk => chunks.push(chunk));
    req.on('end', () => {
      const entry: Recorded = {
        method: req.method ?? 'GET',
        path: req.url ?? '/',
        auth: req.headers.authorization,
        body: Buffer.concat(chunks).toString('utf8'),
      };
      const idx = calls.push(entry) - 1;
      const out = reply(entry, idx);
      const payload = JSON.stringify(out.body);
      res.writeHead(out.status, {
        'content-type': 'application/json',
        'content-length': String(Buffer.byteLength(payload)),
      });
      res.end(payload);
    });
  });
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  try {
    await run({ origin, parent, pk: 'publishable-fixture' }, calls);
  } finally {
    await new Promise<void>((resolve, reject) => server.close(err => (err ? reject(err) : resolve())));
  }
}

test('checkout readback admits only exact 200s and the same tenant resource', async () => {
  const receipt = { paid: true, checkout_session: name };
  for (const [status, result] of [
    [201, receipt],
    [200, { ...receipt, paid: false }],
    [200, { ...receipt, checkout_session: name + '/../other' }],
    [200, { ...receipt, checkout_session: 'other/checkout_sessions/chk_good' }],
  ] as const) {
    await withLoopbackMoney(
      () => ({ status, body: result }),
      async (money, calls) => {
        assert.equal(await readSettledCheckout(money, sid, 'read-fixture'), undefined);
        assert.equal(calls.length, 1);
      },
    );
  }
  for (const [status, row, accepted] of [
    [201, { name }, false],
    [200, { name: name + 'other' }, false],
    [200, { name }, true],
  ] as const) {
    await withLoopbackMoney(
      (_call, idx) => (idx === 0 ? { status: 200, body: receipt } : { status, body: row }),
      async (money, calls) => {
        assert.deepEqual(await readSettledCheckout(money, sid, 'read-fixture'), accepted ? row : undefined);
        assert.deepEqual(
          calls.map(r => [r.method, r.path, r.auth]),
          [
            ['POST', '/v1/money/checkout_sessions:redeem', 'Bearer ' + money.pk],
            ['GET', '/v1/' + name, 'Bearer read-fixture'],
          ],
        );
        assert.deepEqual(JSON.parse(calls[0].body), { checkout_session: sid });
      },
    );
  }
});
