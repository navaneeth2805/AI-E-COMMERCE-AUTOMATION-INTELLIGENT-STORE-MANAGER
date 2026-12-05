import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHmac } from 'node:crypto';
process.env.RELAY_TEST = '1';
process.env.DATA_DIR = mkdtempSync(join(tmpdir(), 'relay-connect-'));
process.env.CONNECTOR_ORIGINS = 'https://fixture.example';
const { db, one } = await import('../server/db.ts');
const { server } = await import('../server/main.ts');
const { register } = await import('../server/auth.ts');
const { connect, sync } = await import('../server/connectors.ts');
const { configureHook } = await import('../server/webhooks.ts');
const { transport } = await import('./transport.ts');
const call = await transport(server);
const native = globalThis.fetch;
after(async () => { globalThis.fetch = native; await new Promise<void>(r => server.close(() => r())); db.close(); rmSync(process.env.DATA_DIR!, { recursive: true, force: true }); });
test('authenticated store fixture, raw event signature, replay, retries and failed sync history', async () => {
    const a = register({ name: 'Ana', organization: 'Studio', email: 'ana@store.test', password: 'long-password-99' }), s = one('SELECT * FROM stores WHERE store_id=?', a.store)!;
    let down = false, reads = 0;
    globalThis.fetch = async (input, opts) => {
        assert.equal((opts?.headers as Record<string, string>).Authorization, 'Bearer fixture-credential');
        if (down)
            return new Response('{}', { status: 429 });
        if (String(input).endsWith('/store'))
            return Response.json({ name: 'Fixture' });
        reads++;
        return Response.json({ products: [{ id: 'p', name: 'Fixture lamp', sku: 'L1', price: 33, stock_on_hand: 4 }], customers: [], orders: [] });
    };
    await connect(a.store, { provider: 'Custom REST', endpoint: 'https://fixture.example', secret: 'fixture-credential' });
    assert.ok(!String(one('SELECT encrypted FROM store_connections')!.encrypted).includes('fixture-credential'));
    const secret = 'a-test-only-webhook-key-with-32-bytes';
    configureHook(a.store, secret);
    const raw = JSON.stringify({ store_id: a.store, event_id: 'test1', event_type: 'inventory.updated' }, null, 2), ts = String(Math.floor(Date.now() / 1000));
    const sign = (t: string) => createHmac('sha256', secret).update(t + '.' + raw).digest('hex');
    const send = (data: string, t = ts, sig = sign(t)) => call('/api/webhooks/store/' + a.store, 'POST', { 'x-relay-timestamp': t, 'x-relay-signature': sig }, data);
    assert.equal((await send(raw + ' ')).status, 401);
    assert.equal((await send(raw, '1000000000')).status, 401);
    assert.equal(reads, 0);
    assert.equal((await send(raw)).status, 200);
    assert.equal((await (await send(raw)).json()).duplicate, true);
    assert.equal(reads, 1);
    down = true;
    await assert.rejects(sync(s), /429/);
    assert.equal(one("SELECT count(*) n FROM workflow_executions WHERE status='Failed'")!.n, 1);
    assert.equal(one('SELECT stock_on_hand FROM products')!.stock_on_hand, 4);
});
