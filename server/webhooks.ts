import type { IncomingMessage } from 'node:http';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { check, now, one, run, tx, type Row } from './db.ts';
import { seal, unseal, sync } from './connectors.ts';
export function configureHook(sid: string, secret: unknown) {
    check(typeof secret === 'string' && secret.length >= 32 && secret.length <= 256, 'Use a signing secret of 32–256 characters');
    check(one("SELECT 1 FROM store_connections WHERE store_id=? AND provider<>'n8n'", sid), 'Verify a store connection first', 409);
    run('INSERT INTO webhook_keys VALUES(?,?,?) ON CONFLICT(store_id) DO UPDATE SET encrypted=excluded.encrypted,updated_at=excluded.updated_at', sid, seal(secret), now());
}
export async function receive(req: IncomingMessage, sid: string) {
    const config = one('SELECT encrypted FROM webhook_keys WHERE store_id=?', sid), s = one('SELECT * FROM stores WHERE store_id=?', sid);
    check(config && s, 'Webhook unavailable', 404);
    const ts = req.headers['x-relay-timestamp'], sig = req.headers['x-relay-signature'];
    check(typeof ts === 'string' && /^\d{10}$/.test(ts) && Math.abs(Date.now() / 1000 - Number(ts)) <= 300, 'Invalid event timestamp', 401);
    const chunks: Buffer[] = [];
    let n = 0;
    for await (const part of req) {
        n += part.length;
        check(n <= 256000, 'Event exceeds 256 KB', 413);
        chunks.push(part);
    }
    const raw = Buffer.concat(chunks), expected = createHmac('sha256', unseal(config.encrypted)).update(ts + '.').update(raw).digest();
    check(typeof sig === 'string' && /^[a-f0-9]{64}$/.test(sig) && timingSafeEqual(expected, Buffer.from(sig, 'hex')), 'Invalid event signature', 401);
    let event: Row;
    try {
        event = JSON.parse(raw.toString());
    }
    catch {
        event = {};
    }
    check(event && event.store_id === sid && typeof event.event_id === 'string' && /^[A-Za-z0-9._:-]{1,128}$/.test(event.event_id), 'Invalid event identity');
    check(['product.created', 'product.updated', 'order.created', 'order.updated', 'payment.confirmed', 'payment.failed', 'inventory.updated', 'customer.created', 'customer.updated', 'cart.abandoned', 'cart.recovered'].includes(event.event_type), 'Unsupported sync event');
    const key = sid + ':' + event.event_id;
    if (one('SELECT 1 FROM processed_events WHERE idempotency_key=?', key))
        return { duplicate: true };
    // The payload requests a fresh pull. Payment amounts and stock always come from the verified provider.
    await sync(s);
    run('INSERT INTO processed_events(idempotency_key,store_id,event_type) VALUES(?,?,?) ON CONFLICT(idempotency_key) DO NOTHING', key, sid, event.event_type);
    return { duplicate: false, synchronized: true };
}
