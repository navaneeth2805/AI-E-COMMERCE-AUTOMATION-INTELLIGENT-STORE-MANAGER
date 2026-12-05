import {recordCart} from './recovery.ts';
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { check, dataDir, HttpError, id, now, num, one, run, str, tx, type Row } from './db.ts';
import { customer, product } from './commerce.ts';
function key() { const f = join(dataDir, 'connections.key'); if (!existsSync(f))
    writeFileSync(f, randomBytes(32), { mode: 0o600, flag: 'wx' }); return readFileSync(f); }
export function seal(secret: string) { const iv = randomBytes(12), c = createCipheriv('aes-256-gcm', key(), iv); const b = Buffer.concat([c.update(secret, 'utf8'), c.final()]); return [iv, c.getAuthTag(), b].map(x => x.toString('base64')).join('.'); }
export function unseal(secret: string) { const [iv, tag, b] = secret.split('.').map(x => Buffer.from(x, 'base64')); const c = createDecipheriv('aes-256-gcm', key(), iv); c.setAuthTag(tag); return Buffer.concat([c.update(b), c.final()]).toString(); }
export const providers = ['WooCommerce', 'Shopify', 'Custom REST', 'n8n'];
function origin(endpoint: string, provider: string) {
    let u: URL;
    try {
        u = new URL(endpoint);
    }
    catch {
        throw new HttpError(400, 'Enter an HTTPS origin');
    }
    check(u.protocol === 'https:' && !u.username && !u.password && !u.search && !u.hash && u.pathname === '/', 'Enter an HTTPS origin without a path');
    const allowed = (process.env.CONNECTOR_ORIGINS || '').split(',').map(s => s.trim());
    check((provider === 'Shopify' && /^[a-z0-9-]+\.myshopify\.com$/.test(u.hostname) && !u.port) || allowed.includes(u.origin), 'Add this exact HTTPS origin to CONNECTOR_ORIGINS on the server first');
    return u.origin;
}
function remote(base: string, provider: string, secret: string) {
    const headers: Record<string, string> = provider === 'Shopify' ? { 'X-Shopify-Access-Token': secret } : provider === 'n8n' ? { 'X-N8N-API-KEY': secret } : { Authorization: provider === 'WooCommerce' ? 'Basic ' + Buffer.from(secret).toString('base64') : 'Bearer ' + secret };
    return async (path: string, payload?: Row, method?: string) => {
        let r: Response;
        try {
            r = await fetch(base + path, { method: method || (payload ? 'POST' : 'GET'), headers: { ...headers, 'Content-Type': 'application/json' }, body: payload ? JSON.stringify(payload) : undefined, redirect: 'error', signal: AbortSignal.timeout(20000) });
        }
        catch {
            throw new HttpError(502, 'Provider unreachable. Check its URL and network access.');
        }
        check(r.ok, 'Provider returned HTTP ' + r.status + (r.status === 429 ? ' · retry after its rate limit resets' : ''), 502);
        check(Number(r.headers.get('content-length') || 0) < 12e6, 'Provider response exceeds 12 MB', 502);
        const chunks: Uint8Array[] = [];
        let size = 0;
        for await (const chunk of r.body as unknown as AsyncIterable<Uint8Array>) {
            size += chunk.length;
            check(size < 12e6, 'Provider response exceeds 12 MB', 502);
            chunks.push(chunk);
        }
        let v;
        try {
            v = JSON.parse(Buffer.concat(chunks).toString());
        }
        catch {
            throw new HttpError(502, 'Provider did not return JSON');
        }
        check(!v?.errors, 'Provider rejected the request. Verify API access scopes.', 502);
        return v;
    };
}
const shopPath = '/admin/api/2026-10/graphql.json';
export async function connect(store: string, b: Row) {
    const provider = str(b.provider, 'provider');
    check(providers.includes(provider), 'Unsupported provider');
    const base = origin(str(b.endpoint, 'endpoint', 500), provider), secret = str(b.secret, 'credential', 2000);
    const req = remote(base, provider, secret);
    if (provider !== 'n8n') {
        const pinned = one('SELECT provider,endpoint FROM sync_sources WHERE store_id=?', store);
        check(!pinned || pinned.provider === provider && pinned.endpoint === base, 'This store already contains data from a different source. Create a new store.', 409);
    }
    let name = '';
    if (provider === 'Shopify') {
        const v = await req(shopPath, { query: '{ shop { name currencyCode } }' });
        name = str(v?.data?.shop?.name, 'Shopify response');
    }
    if (provider === 'WooCommerce') {
        const v = await req('/wp-json/wc/v3/products?per_page=1');
        check(Array.isArray(v), 'Invalid WooCommerce response');
        name = 'WooCommerce';
    }
    if (provider === 'Custom REST') {
        const v = await req('/store');
        name = str(v.name, 'store metadata');
    }
    if (provider === 'n8n') {
        const v = await req('/api/v1/workflows?limit=1');
        check(Array.isArray(v.data), 'Invalid n8n response');
        name = 'n8n';
    }
    tx(() => {
        if (provider !== 'n8n') {
            run('DELETE FROM webhook_keys WHERE store_id=?', store);
            run("DELETE FROM store_connections WHERE store_id=? AND provider<>'n8n'", store);
            run('UPDATE stores SET platform=? WHERE store_id=?', provider, store);
        }
        run('INSERT INTO store_connections VALUES(?,?,?,?,?,NULL) ON CONFLICT(store_id,provider) DO UPDATE SET endpoint=excluded.endpoint,encrypted=excluded.encrypted,verified_at=excluded.verified_at,last_sync=NULL', store, provider, base, seal(secret), now());
    });
    return 'Verified ' + name;
}
export interface Snapshot {
    products: Row[];
    customers: Row[];
    orders: Row[];
}
export function applySnapshot(s: Row, snap: Snapshot) {
    return tx(() => applyInTransaction(s, snap));
}
function applyInTransaction(s: Row, snap: Snapshot & {carts?:Row[]}) {
    const sid = s.store_id;
    for (const collection of [snap.products, snap.customers, snap.orders]) {
        check(Array.isArray(collection) && collection.length <= 50000, 'Invalid collection size');
        const ids = collection.map(v => str(String(v.id ?? ''), 'external ID'));
        check(new Set(ids).size === ids.length, 'Duplicate IDs in snapshot');
    }
    for (const p of snap.products)
        product(sid, p, 'ext:' + p.id);
    for (const c of snap.customers){
        const existing=one('SELECT marketing_consent,suppressed,email FROM customers WHERE store_id=? AND customer_id=?',sid,'ext:'+c.id);
        customer(sid,{...c,marketing_consent:c.marketing_consent??(existing?.email===String(c.email).toLowerCase()?existing?.marketing_consent:0),suppressed:c.suppressed??existing?.suppressed},'ext:'+c.id);
    }
    for (const o of snap.orders) {
        const k = 'ext:' + o.id;
        check(o.currency === s.currency, 'Order currency differs from store currency');
        check(Number.isFinite(Date.parse(o.date)), 'Invalid order date');
        check(['PAID', 'PENDING', 'REFUNDED', 'FAILED'].includes(o.payment_status), 'Unknown payment status');
        const confirmed = o.payment_status === 'PAID';
        const cid = o.customer_id ? 'ext:' + o.customer_id : null;
        run(`INSERT INTO orders(store_id,order_id,customer_id,order_date,total,currency,payment_status,fulfillment_status,lifecycle_state) VALUES(?,?,?,?,?,?,?,?,?) ON CONFLICT(store_id,order_id) DO UPDATE SET customer_id=excluded.customer_id,total=excluded.total,payment_status=excluded.payment_status,fulfillment_status=excluded.fulfillment_status,lifecycle_state=excluded.lifecycle_state`, sid, k, cid, new Date(o.date).toISOString(), num(o.total, 'order total'), s.currency, o.payment_status, String(o.fulfillment_status || 'Unfulfilled').slice(0, 80), confirmed ? 'CONFIRMED' : 'PENDING');
        check(Array.isArray(o.items), 'Missing order lines');
        run('DELETE FROM order_items WHERE store_id=? AND order_id=?', sid, k);
        for (const i of o.items) {
            const recorded = one('SELECT unit_cost FROM product_cost_history WHERE store_id=? AND product_id=? AND effective_at<=? ORDER BY effective_at DESC,entry_id DESC LIMIT 1',sid,'ext:'+i.product_id,new Date(o.date).toISOString());
            const saleCost=i.unit_cost==null ? recorded?.unit_cost??null : num(i.unit_cost,'sale-time cost');
            run('INSERT INTO sale_costs VALUES(?,?,?,?) ON CONFLICT(store_id,order_id,sku) DO UPDATE SET unit_cost=coalesce(sale_costs.unit_cost,excluded.unit_cost)',sid,k,str(i.sku,'line SKU'),saleCost);
            const quantity = num(i.quantity, 'quantity', true);
            check(quantity > 0, 'Invalid order quantity');
            run('INSERT INTO order_items VALUES(?,?,?,?,?,?) ON CONFLICT(store_id,order_id,sku) DO UPDATE SET quantity=order_items.quantity+excluded.quantity', sid, k, 'ext:' + i.product_id, str(i.sku, 'line SKU'), quantity, num(i.price, 'line price'));
        }
    }
    if(snap.carts!==undefined){
        check(Array.isArray(snap.carts)&&snap.carts.length<=50000,'Invalid cart collection');
        for(const c of snap.carts)recordCart(sid,{...c,cart_id:'ext:'+str(String(c.id??''),'cart ID'),customer_id:'ext:'+c.customer_id});
    }
    return snap.products.length + ' products, ' + snap.orders.length + ' orders, ' + snap.customers.length + ' customers';
}
type Request = ReturnType<typeof remote>;
async function woo(req: Request): Promise<Snapshot> {
    async function pages(path: string) { const out: Row[] = []; for (let i = 1; i <= 500; i++) {
        const a = await req('/wp-json/wc/v3/' + path + '?per_page=100&page=' + i);
        check(Array.isArray(a), 'Invalid WooCommerce page');
        out.push(...a);
        if (a.length < 100)
            return out;
    } throw new HttpError(400, 'Catalog exceeds supported page limit'); }
    const products: Row[] = [];
    for (const p of await pages('products')) {
        const variants = p.type === 'variable' ? await pages('products/' + p.id + '/variations') : [p];
        for (const v of variants) {
            check(v.stock_quantity !== null && v.stock_quantity !== undefined, 'Enable quantity tracking for all imported SKUs');
            products.push({ id: v.id, sku: v.sku, name: p.name + (v.id === p.id ? '' : ' · ' + (v.attributes || []).map((x: Row) => x.option).join(' / ')), category: p.categories?.[0]?.name, stock_on_hand: v.stock_quantity, price: v.price });
        }
    }
    const customers = (await pages('customers')).map(c => ({ id: c.id, name: [c.first_name, c.last_name].join(' ').trim() || c.email, email: c.email, phone: c.billing?.phone }));
    const orders = (await pages('orders')).map(o => ({ id: o.id, date: o.date_created_gmt + 'Z', currency: o.currency, total: o.total, customer_id: o.customer_id, payment_status: o.status === 'refunded' ? 'REFUNDED' : o.status === 'failed' ? 'FAILED' : o.date_paid_gmt ? 'PAID' : 'PENDING', fulfillment_status: o.status, items: o.line_items.map((i: Row) => ({ product_id: i.variation_id || i.product_id, sku: i.sku, quantity: i.quantity, price: i.price })) }));
    return { products, customers, orders };
}
async function shop(req: Request): Promise<Snapshot> {
    async function pages(field: string, fields: string) { const out: Row[] = []; let after: string | null = null; for (let i = 0; i < 500; i++) {
        const query = 'query($after:String){' + field + '(first:100,after:$after){nodes{' + fields + '}pageInfo{hasNextPage endCursor}}}';
        const d: Row = (await req(shopPath, { query, variables: { after } })).data[field];
        out.push(...d.nodes);
        if (!d.pageInfo.hasNextPage)
            return out;
        after = d.pageInfo.endCursor;
    } throw new HttpError(400, 'Shopify page limit reached'); }
    const products = (await pages('productVariants', 'id sku title price inventoryQuantity product{title productType}')).map(p => { check(p.inventoryQuantity != null, 'Quantity tracking required'); return { id: p.id, sku: p.sku, name: p.product.title + (p.title === 'Default Title' ? '' : ' · ' + p.title), category: p.product.productType, stock_on_hand: p.inventoryQuantity, price: p.price }; });
    const customers = (await pages('customers', 'id displayName defaultEmailAddress{emailAddress}')).map(c => ({ id: c.id, name: c.displayName, email: c.defaultEmailAddress?.emailAddress }));
    const orders = (await pages('orders', 'id createdAt displayFinancialStatus displayFulfillmentStatus customer{id} currentTotalPriceSet{shopMoney{amount currencyCode}} lineItems(first:250){pageInfo{hasNextPage} nodes{sku quantity variant{id} originalUnitPriceSet{shopMoney{amount}}}}')).map(o => { check(!o.lineItems.pageInfo.hasNextPage, 'Orders over 250 line items require a bulk import'); return { id: o.id, date: o.createdAt, total: o.currentTotalPriceSet.shopMoney.amount, currency: o.currentTotalPriceSet.shopMoney.currencyCode, customer_id: o.customer?.id, payment_status: ['PAID', 'REFUNDED'].includes(o.displayFinancialStatus) ? o.displayFinancialStatus : 'PENDING', fulfillment_status: o.displayFulfillmentStatus, items: o.lineItems.nodes.map((i: Row) => ({ sku: i.sku, product_id: i.variant?.id, quantity: i.quantity, price: i.originalUnitPriceSet.shopMoney.amount })) }; });
    return { products, customers, orders };
}
function connection(s: string, provider?: string) { const c = provider ? one('SELECT * FROM store_connections WHERE store_id=? AND provider=?', s, provider) : one("SELECT * FROM store_connections WHERE store_id=? AND provider<>'n8n'", s); check(c, 'Connect and verify a provider first', 409); return { c, req: remote(origin(c.endpoint, c.provider), c.provider, unseal(c.encrypted)) }; }
const syncing = new Set<string>();
export async function sync(s: Row) {
    const sid = s.store_id;
    check(!syncing.has(sid), 'A sync is already running', 409);
    const { c, req } = connection(sid);
    syncing.add(sid);
    try {
        const snap = c.provider === 'WooCommerce' ? await woo(req) : c.provider === 'Shopify' ? await shop(req) : await req('/snapshot');
        const detail = tx(() => {
            check(one('SELECT 1 FROM store_connections WHERE store_id=? AND provider=? AND verified_at=?', sid, c.provider, c.verified_at), 'Connection changed. Retry sync.', 409);
            const result = applyInTransaction(s, snap);
            run('INSERT OR IGNORE INTO sync_sources VALUES(?,?,?)', sid, c.provider, c.endpoint);
            run('UPDATE store_connections SET last_sync=? WHERE store_id=? AND provider=?', now(), sid, c.provider);
            return result;
        });
        run('INSERT INTO workflow_executions VALUES(?,?,?,?,?,?)', id(), sid, 'Store synchronization', 'Completed', detail, now());
        return detail;
    }
    catch (e) {
        if (one('SELECT 1 FROM stores WHERE store_id=?', sid))
            run('INSERT INTO workflow_executions VALUES(?,?,?,?,?,?)', id(), sid, 'Store synchronization', 'Failed', e instanceof HttpError ? e.message : 'Invalid upstream records', now());
        throw e;
    }
    finally {
        syncing.delete(sid);
    }
}
export async function workflows(s: string) { const { req } = connection(s, 'n8n'); const v = await req('/api/v1/workflows?limit=100'); return v.data.map((w: Row) => ({ id: w.id, name: w.name, active: w.active })); }
export async function toggleWorkflow(s: string, wid: string, active: boolean) { const { req } = connection(s, 'n8n'); const u = '/api/v1/workflows/' + encodeURIComponent(wid); await req(u + (active ? '/activate' : '/deactivate'), undefined, 'POST'); const w = await req(u); check(w.active === active, 'n8n did not confirm the change', 502); return w.active; }
