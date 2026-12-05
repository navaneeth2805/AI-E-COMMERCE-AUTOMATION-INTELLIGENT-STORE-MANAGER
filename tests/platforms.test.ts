import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
process.env.DATA_DIR = mkdtempSync(join(tmpdir(), 'relay-platforms-'));
process.env.CONNECTOR_ORIGINS = 'https://woo.example,https://flows.example';
const { db, one } = await import('../server/db.ts');
const { register } = await import('../server/auth.ts');
const { connect, sync, workflows, toggleWorkflow } = await import('../server/connectors.ts');
const original = globalThis.fetch;
after(() => { globalThis.fetch = original; db.close(); rmSync(process.env.DATA_DIR!, { recursive: true, force: true }); });
test('WooCommerce paged collections, Shopify GraphQL and n8n use provider-confirmed state', async () => {
    const date = new Date().toISOString().slice(0, 19);
    let active = false;
    globalThis.fetch = async (input, opts) => {
        const url = new URL(String(input));
        const h = opts?.headers as Record<string, string>;
        if (url.hostname === 'woo.example') {
            assert.ok(h.Authorization.startsWith('Basic '));
            if (url.pathname.endsWith('/products'))
                return Response.json([{ id: 1, sku: 'mug', name: 'Mug', price: '20', stock_quantity: 4, categories: [{ name: 'Objects' }] }]);
            if (url.pathname.endsWith('/customers'))
                return Response.json([{ id: 7, email: 'a@example.test', first_name: 'A' }]);
            return Response.json([{ id: 8, date_created_gmt: date, date_paid_gmt: date, currency: 'USD', total: 20, customer_id: 7, status: 'completed', line_items: [{ product_id: 1, sku: 'mug', quantity: 1, price: 20 }] }]);
        }
        if (url.hostname.endsWith('.myshopify.com')) {
            assert.equal(h['X-Shopify-Access-Token'], 'testkey');
            const q = JSON.parse(String(opts?.body)).query;
            if (q.includes('shop {'))
                return Response.json({ data: { shop: { name: 'Shop' } } });
            const f = ['productVariants', 'customers', 'orders'].find(x => q.includes(x + '('))!;
            const nodes = f === 'productVariants' ? [{ id: 'v1', sku: 'bag', title: 'Default Title', price: '45', inventoryQuantity: 10, product: { title: 'Bag', productType: 'Carry' } }] : f === 'customers' ? [{ id: 'c1', displayName: 'B', defaultEmailAddress: { emailAddress: 'b@example.test' } }] : [{ id: 'o1', createdAt: date + 'Z', displayFinancialStatus: 'PENDING', displayFulfillmentStatus: 'UNFULFILLED', customer: { id: 'c1' }, currentTotalPriceSet: { shopMoney: { amount: '45', currencyCode: 'USD' } }, lineItems: { pageInfo: { hasNextPage: false }, nodes: [{ sku: 'bag', quantity: 1, variant: { id: 'v1' }, originalUnitPriceSet: { shopMoney: { amount: '45' } } }] } }];
            return Response.json({ data: { [f]: { nodes, pageInfo: { hasNextPage: false } } } });
        }
        assert.equal(h['X-N8N-API-KEY'], 'testkey');
        if (url.pathname.endsWith('/activate'))
            active = true;
        const w = { id: 'wf1', name: 'Test flow', active };
        return Response.json(url.pathname.endsWith('/workflows') ? { data: [w] } : w);
    };
    for (const [provider, endpoint, secret] of [['WooCommerce', 'https://woo.example', 'ck_test:cs_test'], ['Shopify', 'https://fixture.myshopify.com', 'testkey']]) {
        const { store } = register({}, true);
        await connect(store, { provider, endpoint, secret });
        await sync(one('SELECT * FROM stores WHERE store_id=?', store)!);
        assert.equal(one('SELECT count(*) n FROM products WHERE store_id=?', store)!.n, 1);
        assert.equal(one('SELECT payment_status FROM orders WHERE store_id=?', store)!.payment_status, provider === 'Shopify' ? 'PENDING' : 'PAID');
    }
    const { store } = register({}, true);
    await connect(store, { provider: 'n8n', endpoint: 'https://flows.example', secret: 'testkey' });
    assert.equal((await workflows(store))[0].active, false);
    assert.equal(await toggleWorkflow(store, 'wf1', true), true);
});
