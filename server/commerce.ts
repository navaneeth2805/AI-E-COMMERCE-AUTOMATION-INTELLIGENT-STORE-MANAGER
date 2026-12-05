import { check, email, id, num, one, rows, run, str, tx, now, type Row } from './db.ts';
export function product(store: string, b: Row, productId?: string) {
    const product_id = productId || id(), sku = str(b.sku, 'SKU', 90), name = str(b.name, 'product name');
    const stock = num(b.stock_on_hand ?? 0, 'stock', true), reserved = Number(one('SELECT reserved_stock FROM products WHERE store_id=? AND product_id=?', store, product_id)?.reserved_stock || 0);
    check(stock >= reserved, 'Stock cannot fall below reserved units');
    check(!one('SELECT 1 FROM products WHERE store_id=? AND sku=? AND product_id<>?', store, sku, product_id), 'SKU already exists', 409);
    const prior = one('SELECT stock_on_hand,cost,supplier,lead_time_days,safety_stock,reorder_threshold,max_stock FROM products WHERE store_id=? AND product_id=?', store, product_id);
    const price = num(b.price, 'price'), cost = b.cost === undefined ? prior?.cost ?? null : b.cost === '' || b.cost === null ? null : num(b.cost, 'cost'), threshold = num(b.reorder_threshold ?? prior?.reorder_threshold ?? 10, 'threshold', true), safety = num(b.safety_stock ?? prior?.safety_stock ?? 3, 'safety stock', true);
    check(safety <= threshold, 'Safety stock must be at or below the reorder threshold');
    run(`INSERT INTO products(store_id,product_id,sku,name,category,supplier,price,cost,stock_on_hand,reorder_threshold,safety_stock,max_stock,lead_time_days)
 VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(store_id,product_id) DO UPDATE SET sku=excluded.sku,name=excluded.name,category=excluded.category,supplier=excluded.supplier,price=excluded.price,cost=excluded.cost,stock_on_hand=excluded.stock_on_hand,reorder_threshold=excluded.reorder_threshold,safety_stock=excluded.safety_stock,max_stock=excluded.max_stock,lead_time_days=excluded.lead_time_days,updated_at=CURRENT_TIMESTAMP`, store, product_id, sku, name, String(b.category || 'General').slice(0, 80), String(b.supplier ?? prior?.supplier ?? '').slice(0, 160), price, cost, stock, threshold, safety, b.max_stock === undefined ? prior?.max_stock ?? null : b.max_stock ? num(b.max_stock, 'max stock', true) : null, num(b.lead_time_days ?? prior?.lead_time_days ?? 7, 'lead time', true));
    if (stock !== Number(prior?.stock_on_hand || 0))
        run('INSERT INTO inventory_events(store_id,product_id,event_type,quantity_change,ref) VALUES(?,?,?,?,?)', store, product_id, 'Stock update', stock - Number(prior?.stock_on_hand || 0), sku);
    return product_id;
}
export function customer(store: string, b: Row, cid?: string) {
    const key = cid || id();
    const mail = email(b.email);
    run(`INSERT INTO customers(store_id,customer_id,email,name,phone,marketing_consent,suppressed,registration_date) VALUES(?,?,?,?,?,?,?,?)
 ON CONFLICT(store_id,customer_id) DO UPDATE SET email=excluded.email,name=excluded.name,phone=excluded.phone,marketing_consent=excluded.marketing_consent,suppressed=excluded.suppressed`, store, key, mail, str(b.name || mail, 'customer name'), String(b.phone || '').slice(0, 50), Number(b.marketing_consent === true || b.marketing_consent === 1), Number(b.suppressed === true || b.suppressed === 1), now());
    return key;
}
export function catalog(store: string) {
    return rows(`SELECT p.*,p.stock_on_hand-p.reserved_stock available,coalesce(t.units,0) units_30d FROM products p LEFT JOIN
 (SELECT i.store_id,i.product_id,sum(i.quantity) units FROM order_items i JOIN orders o ON o.store_id=i.store_id AND o.order_id=i.order_id WHERE i.store_id=? AND o.payment_status='PAID' AND julianday(o.order_date)>=julianday('now','-30 days') GROUP BY i.store_id,i.product_id)t ON p.store_id=t.store_id AND p.product_id=t.product_id WHERE p.store_id=? AND p.status='active' ORDER BY p.name`, store, store).map(p => {
        const health = p.available <= 0 ? 'Out of stock' : p.available <= p.safety_stock ? 'Critical stock' : p.available <= p.reorder_threshold ? 'Low stock' : p.max_stock && p.stock_on_hand > p.max_stock ? 'Overstocked' : 'In stock';
        const rate = p.units_30d / 30;
        return { ...p, health, days: rate ? Math.round(10 * p.available / rate) / 10 : null, reorder: rate && health !== 'Overstocked' ? Math.max(0, Math.ceil(rate * (p.lead_time_days + 7) + p.safety_stock - p.available)) : null } as Row;
    });
}
export function clients(s: string) { return rows(`SELECT c.*,count(o.order_id) purchases,coalesce(sum(CASE WHEN o.payment_status='PAID' THEN o.total ELSE 0 END),0) spent FROM customers c LEFT JOIN orders o ON o.store_id=c.store_id AND o.customer_id=c.customer_id WHERE c.store_id=? GROUP BY c.customer_id ORDER BY spent DESC,c.name`, s); }
export function orders(s: string) { return rows(`SELECT o.order_id,o.customer_id,o.order_date,o.total,o.currency,o.payment_status,o.fulfillment_status,o.lifecycle_state,coalesce(c.name,'Guest') customer FROM orders o LEFT JOIN customers c ON c.store_id=o.store_id AND c.customer_id=o.customer_id WHERE o.store_id=? ORDER BY o.order_date DESC`, s); }
export function orderDetail(s: string, k: string): Row { const o = one('SELECT order_id,total,currency,order_date,fulfillment_status,payment_status FROM orders WHERE store_id=? AND order_id=?', s, k); check(o, 'Order not found', 404); return { ...o, items: rows('SELECT sku,quantity,price FROM order_items WHERE store_id=? AND order_id=?', s, k) }; }
export function manualOrder(store: Row, b: Row) {
    const sid = store.store_id;
    check(Array.isArray(b.items) && b.items.length > 0 && b.items.length <= 100, 'Add 1–100 order items');
    if (b.customer_id)
        check(one('SELECT 1 FROM customers WHERE store_id=? AND customer_id=?', sid, b.customer_id), 'Customer not found');
    const items = b.items.map((i: Row) => { const p = one("SELECT * FROM products WHERE store_id=? AND product_id=? AND status='active'", sid, i.product_id); check(p, 'Product not found'); const q = num(i.quantity, 'quantity', true); check(q > 0, 'Quantity must be positive'); return { p, q }; });
    check(new Set(items.map((i: {
        p: Row;
    }) => i.p.product_id)).size === items.length, 'Duplicate line items');
    const k = 'R-' + id().slice(0, 8).toUpperCase();
    return tx(() => { run("INSERT INTO orders(store_id,order_id,customer_id,order_date,total,currency,payment_status,fulfillment_status) VALUES(?,?,?,?,?,?,'PENDING','Unfulfilled')", sid, k, b.customer_id || null, now(), items.reduce((c: number, i: {
        p: Row;
        q: number;
    }) => c + Math.round(i.p.price * 100) * i.q, 0) / 100, store.currency); for (const { p, q } of items)
        run('INSERT INTO order_items VALUES(?,?,?,?,?,?)', sid, k, p.product_id, p.sku, q, p.price); return k; });
}
export function audit(s: string) {
    return tx(() => {
        let added = 0;
        const products = catalog(s);
        for (const p of products.filter(p => p.health !== 'In stock')) {
            const key = [s, p.health, p.sku, now().slice(0, 10)].join(':');
            added += Number(run('INSERT OR IGNORE INTO alerts(store_id,alert_type,entity_id,priority,payload,dedupe_key) VALUES(?,?,?,?,?,?)', s, p.health, p.product_id, p.available <= p.safety_stock ? 'High' : 'Normal', JSON.stringify({ name: p.name, available: p.available, reorder: p.reorder }), key).changes);
        }
        const detail = products.length + ' products checked · ' + added + ' new alerts';
        run('INSERT INTO workflow_executions VALUES(?,?,?,?,?,?)', id(), s, 'Inventory audit', 'Completed', detail, now());
        return detail;
    });
}
export function overview(s: string, start: string, end: string) {
    const products = catalog(s), all = orders(s), customers = clients(s);
    const selected = all.filter(o => o.order_date.slice(0, 10) >= start && o.order_date.slice(0, 10) <= end);
    const startMs = Date.parse(start), span = Date.parse(end) - startMs + 86400000;
    const priorStart = new Date(startMs - span).toISOString().slice(0, 10);
    const prior = all.filter(o => o.order_date.slice(0, 10) >= priorStart && o.order_date.slice(0, 10) < start);
    const revenue = (a: Row[]) => a.reduce((n, o) => n + (o.payment_status === 'PAID' ? o.total : 0), 0);
    const active = (a: Row[]) => new Set(a.map(o => o.customer_id).filter(Boolean)).size;
    const values = (a: Row[]) => { const paid = a.filter(o => o.payment_status === 'PAID'); return [revenue(a), a.length, active(a), paid.length ? revenue(a) / paid.length : 0]; };
    const current = values(selected), prev = values(prior);
    const series: Row[] = [];
    for (let t = startMs; t <= Date.parse(end); t += 86400000)
        series.push({ date: new Date(t).toISOString().slice(0, 10), revenue: 0, orders: 0 });
    for (const o of selected) {
        const d = series[Math.floor((Date.parse(o.order_date.slice(0, 10)) - startMs) / 86400000)];
        if (d) {
            d.orders++;
            if (o.payment_status === 'PAID')
                d.revenue += o.total;
        }
    }
    const top = rows(`SELECT i.sku,coalesce(p.name,i.sku) name,coalesce(p.category,'General') category,sum(i.quantity) units,sum(i.quantity*i.price) sales FROM order_items i JOIN orders o ON o.store_id=i.store_id AND o.order_id=i.order_id LEFT JOIN products p ON p.store_id=i.store_id AND p.product_id=i.product_id WHERE i.store_id=? AND o.payment_status='PAID' AND substr(o.order_date,1,10) BETWEEN ? AND ? GROUP BY i.sku ORDER BY sales DESC LIMIT 8`, s, start, end);
    return { current, prev, series, top, products: products.length, inventoryValue: products.reduce((v, p) => v + p.cost * p.stock_on_hand, 0), atRisk: products.filter(p => ['Low stock', 'Critical stock', 'Out of stock'].includes(p.health)).sort((a, b) => a.available - b.available), pending: all.filter(o => o.payment_status === 'PENDING').length, customerCount: customers.length, recent: selected.slice(0, 6), start, end };
}
