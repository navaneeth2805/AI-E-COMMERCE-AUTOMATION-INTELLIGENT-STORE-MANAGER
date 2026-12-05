import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { readFileSync, existsSync, statSync } from 'node:fs';
import { resolve, extname, sep } from 'node:path';
import { check, db, email, HttpError, id, now, one, rows, run, str, storeInfo, addStore, tx, type Row } from './db.ts';
import { digest, register, login, makeSession, session, storeFor, workspace, permission } from './auth.ts';
import { catalog, clients, customer, product, orders, orderDetail, manualOrder, audit, overview } from './commerce.ts';
import { connect, sync, workflows, toggleWorkflow } from './connectors.ts';
import { consume, mailEnabled, sendAccountLink } from './accounts.ts';
import { configureHook, receive } from './webhooks.ts';
import { aiInfo, aiIntent, localIntent } from './ai.ts';
import {operationPages,operationRequest} from './operationRoutes.ts';
import {startRecoveryWorker} from './recovery.ts';
import { seedDemo } from './demo.ts';
const managers = ['Owner', 'Administrator', 'Manager'], admins = ['Owner', 'Administrator'], staff = [...managers, 'Staff'];
const attempts = new Map<string, {
    n: number;
    end: number;
}>();
const cleanup = setInterval(() => { for (const [k, v] of attempts)
    if (v.end < Date.now())
        attempts.delete(k); }, 300000);
cleanup.unref();
function limit(k: string, max: number) { let v = attempts.get(k); if (!v || v.end < Date.now()) {
    v = { n: 0, end: Date.now() + 600000 };
    attempts.set(k, v);
} check(++v.n <= max, 'Too many requests. Try again later.', 429); }
function dates(url: URL) {
    const end = url.searchParams.get('end') || now().slice(0, 10), start = url.searchParams.get('start') || new Date(Date.now() - 29 * 86400000).toISOString().slice(0, 10);
    for (const d of [start, end])
        check(/^\d{4}-\d{2}-\d{2}$/.test(d) && Number.isFinite(Date.parse(d)) && new Date(d).toISOString().startsWith(d), 'Invalid date');
    check(end >= start && Date.parse(end) - Date.parse(start) <= 365 * 86400000, 'Select up to 366 days');
    return { start, end };
}
async function body(req: IncomingMessage) { let size = 0; const parts: Buffer[] = []; for await (const part of req) {
    size += part.length;
    check(size <= 2e6, 'Request too large', 413);
    parts.push(part);
} try {
    const b = JSON.parse(Buffer.concat(parts).toString() || '{}');
    check(b && typeof b === 'object' && !Array.isArray(b), 'JSON object required');
    return b;
}
catch {
    throw new HttpError(400, 'Invalid JSON body');
} }
const secure = process.env.COOKIE_SECURE === 'true' ? ' Secure;' : '';
function cookie(res: ServerResponse, token: string) { res.setHeader('Set-Cookie', 'relay_session=' + token + '; Path=/; HttpOnly; SameSite=Strict;' + secure + ' Max-Age=' + (token ? 604800 : 0)); }
function log(u: Row, action: string, entity: string) { run('INSERT INTO audit_logs(org_id,user_id,action,entity) VALUES(?,?,?,?)', u.org_id, u.id, action, entity); }
export const server = createServer(async (req, res) => {
    const method = req.method || 'GET', url = new URL(req.url || '/', 'http://localhost'), path = url.pathname, ip = req.socket.remoteAddress || 'local';
    const token = req.headers.cookie?.match(/(?:^|;\s*)relay_session=([a-f0-9]{64})(?:;|$)/)?.[1] || '';
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'same-origin');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Content-Security-Policy', "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");
    const json = (v: unknown, status = 200) => { res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(v)); };
    try {
        if (!path.startsWith('/api/')) {
            check(method === 'GET' || method === 'HEAD', 'Unsupported method', 405);
            const root = resolve('dist'), asset = path.startsWith('/assets/') || path === '/mark.svg';
            let file = asset ? resolve(root, '.' + decodeURIComponent(path)) : resolve(root, 'index.html');
            check(file.startsWith(root + sep) && existsSync(file) && statSync(file).isFile(), 'Frontend missing. Run npm run build.', 404);
            if (!asset && !['/', '/login', '/register', '/forgot-password', '/reset-password', '/verify-email'].includes(path) && !session(token)) {
                res.writeHead(302, { Location: '/login' });
                res.end();
                return;
            }
            const types: Row = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };
            res.writeHead(200, { 'Content-Type': types[extname(file)] || 'application/octet-stream', 'Cache-Control': asset ? 'public, max-age=3600' : 'no-cache' });
            res.end(method === 'HEAD' ? undefined : readFileSync(file));
            return;
        }
        if (method === 'POST' && /^\/api\/webhooks\/store\/[a-f0-9-]{36}$/.test(path)) {
            limit('hook:' + ip, 240);
            return json(await receive(req, path.split('/').pop()!));
        }
        if (method !== 'GET') {
            check(req.headers['x-relay-request'] === '1' && (!req.headers.origin || req.headers.origin === (process.env.PUBLIC_ORIGIN || 'http://' + req.headers.host)), 'Invalid request origin', 403);
        }
        if (path === '/api/health' && method === 'GET')
            return json({ status: 'ok' });
        const b: Row = method === 'GET' ? {} : await body(req);
        if (method === 'POST' && path === '/api/auth/forgot-password') {
            limit('mail:' + ip, 8);
            check(mailEnabled(), 'Account email is not configured. Ask the workspace operator to enable SMTP or local mail preview.', 503);
            await sendAccountLink(email(b.email), 'reset').catch(() => { });
            return json({ message: 'If this address has an account, check your email for a reset link.' });
        }
        if (method === 'POST' && (path === '/api/auth/reset-password' || path === '/api/auth/verify-email')) {
            limit('token:' + ip, 20);
            const reset = path.endsWith('reset-password');
            consume(b.token, reset ? 'reset' : 'verify', b.password);
            return json({ message: reset ? 'Password updated. Sign in with your new password.' : 'Email verified.' });
        }
        if (['/api/auth/register', '/api/auth/demo', '/api/auth/login'].includes(path) && method === 'POST') {
            limit('auth:' + ip, 35);
            let account;
            if (path.endsWith('/demo')) {
                const a = register({}, true);
                seedDemo(a.store);
                account = a;
            }
            else if (path.endsWith('/register'))
                account = register(b);
            else
                account = login(b);
            if (token)
                run('DELETE FROM sessions WHERE token=?', digest(token));
            const t = makeSession(account.uid, account.org);
            cookie(res, t);
            return json(workspace(session(t)!));
        }
        const u = session(token);
        check(u, 'Sign in to continue', 401);
        if (path === '/api/auth/logout' && method === 'POST') {
            run('DELETE FROM sessions WHERE token=?', digest(token));
            cookie(res, '');
            return json({ ok: true });
        }
        if (path === '/api/auth/send-verification' && method === 'POST') {
            check(!u.demo, 'Use a registered account', 403);
            check(mailEnabled(), 'Configure SMTP or LOCAL_MAIL_PREVIEW on the server first.', 503);
            limit('verify:' + u.id, 5);
            await sendAccountLink(u.email, 'verify');
            return json({ message: 'Verification link requested.' });
        }
        if (path === '/api/workspace' && method === 'GET')
            return json(workspace(u));
        if (path === '/api/organizations' && method === 'POST') {
            check(!u.demo, 'Create an account to add an organization', 403);
            const k = id(), name = str(b.name, 'organization');
            tx(() => { run('INSERT INTO organizations VALUES(?,?,0)', k, name); run('INSERT INTO organization_members VALUES(?,?,?)', k, u.id, 'Owner'); addStore(k, { name: b.store || name, currency: b.currency }); run('UPDATE sessions SET org_id=? WHERE token=?', k, digest(token)); });
            return json(workspace(session(token)!));
        }
        if (path === '/api/organizations/switch' && method === 'POST') {
            check(one('SELECT 1 FROM organization_members WHERE user_id=? AND org_id=?', u.id, b.id), 'Organization not found', 404);
            run('UPDATE sessions SET org_id=? WHERE token=?', b.id, digest(token));
            return json(workspace(session(token)!));
        }
        if (path === '/api/stores' && method === 'POST') {
            permission(u, managers);
            const k = addStore(u.org_id, b);
            log(u, 'Created store', k);
            return json({ id: k });
        }
        if (path === '/api/team') {
            permission(u, admins);
            if (method === 'GET')
                return json(rows('SELECT u.email,u.name,m.role FROM organization_members m JOIN users u ON u.id=m.user_id WHERE m.org_id=?', u.org_id));
            if (method === 'POST') {
                permission(u, ['Owner']);
                check(!u.demo, 'Unavailable in the demo', 403);
                const person = one('SELECT id FROM users WHERE email=?', email(b.email));
                check(person, 'This person must register first', 404);
                check(person.id !== u.id && ['Administrator', 'Manager', 'Staff', 'Viewer'].includes(b.role), 'Invalid member or role');
                check(!one("SELECT 1 FROM organization_members WHERE org_id=? AND user_id=? AND role='Owner'", u.org_id, person.id), 'Owner role is protected', 403);
                run('INSERT INTO organization_members VALUES(?,?,?) ON CONFLICT(org_id,user_id) DO UPDATE SET role=excluded.role', u.org_id, person.id, b.role);
                log(u, 'Updated team membership', person.id);
                return json({ ok: true });
            }
        }
        const [, , prefix, sid, section = '', key = '', op = ''] = path.split('/').map(decodeURIComponent);
        check(prefix === 'stores' && sid, 'Route not found', 404);
        const s = storeFor(u, sid);
        if (!section && method === 'PUT') {
            permission(u, managers);
            const v = storeInfo(b);
            check(s.currency === v.currency || !one('SELECT 1 FROM orders WHERE store_id=?', sid), 'Currency is locked after the first order');
            run('UPDATE stores SET store_name=?,currency=?,timezone=? WHERE store_id=?', v.name, v.currency, v.zone, sid);
            log(u, 'Updated store', sid);
            return json({ ok: true });
        }
        if (!section && method === 'DELETE') {
            permission(u, ['Owner']);
            check(b.confirm === s.store_name, 'Type the exact store name');
            check(one('SELECT count(*) n FROM stores WHERE org_id=?', u.org_id)!.n > 1, 'Keep at least one store in the organization');
            tx(() => { for (const t of ['order_items', 'inventory_events', 'carts', 'returns', 'alerts', 'processed_events', 'exceptions', 'ai_insights', 'analytics', 'error_logs']) {
                if (t !== 'error_logs')
                    run('DELETE FROM ' + t + ' WHERE store_id=?', sid);
            } run('DELETE FROM stores WHERE store_id=?', sid); log(u, 'Removed store', sid); });
            return json({ ok: true });
        }
        const { start, end } = dates(url);
        if(operationPages.includes(section))return json(await operationRequest(s,u,section,key,method,b,start,end));
        if (method === 'GET') {
            switch (section) {
                case 'overview': return json(overview(sid, start, end));
                case 'products':
                case 'inventory': return json(catalog(sid));
                case 'movements': return json(rows('SELECT * FROM inventory_events WHERE store_id=? ORDER BY event_id DESC LIMIT 100', sid));
                case 'orders': return json(key ? orderDetail(sid, key) : orders(sid));
                case 'customers': return json(clients(sid));
                case 'alerts': return json(rows("SELECT * FROM alerts WHERE store_id=? AND (audience IS NULL OR audience=? OR ? IN ('Owner','Administrator')) ORDER BY alert_id DESC", sid,u.role,u.role).map(a => ({ ...a, payload: JSON.parse(a.payload) })));
                case 'executions': return json(rows('SELECT * FROM workflow_executions WHERE store_id=? ORDER BY ts DESC LIMIT 250', sid));
                case 'connections': return json(rows("SELECT provider,endpoint,verified_at,last_sync,EXISTS(SELECT 1 FROM webhook_keys WHERE store_id=store_connections.store_id) hook_enabled FROM store_connections WHERE store_id=?", sid));
                case 'assistant-config': return json(u.demo ? { provider: null } : aiInfo());
                case 'workflows':
                    permission(u, admins);
                    return json(await workflows(sid));
            }
        }
        if (section === 'products') {
            permission(u, managers);
            if (method === 'POST' && key === 'import') {
                check(Array.isArray(b.products) && b.products.length && b.products.length <= 2000, 'Import 1–2000 rows');
                tx(() => { for (const p of b.products)
                    product(sid, p, one('SELECT product_id FROM products WHERE store_id=? AND sku=?', sid, p.sku)?.product_id); });
                log(u, 'Imported products', sid);
                return json({ count: b.products.length });
            }
            if (method === 'POST' && !key || method === 'PUT' && key) {
                if (key)
                    check(one('SELECT 1 FROM products WHERE store_id=? AND product_id=?', sid, key), 'Product not found', 404);
                const k = tx(() => product(sid, b, key || undefined));
                log(u, 'Saved product', k);
                return json({ id: k });
            }
            if (method === 'DELETE' && key) {
                check(run("UPDATE products SET status='archived' WHERE store_id=? AND product_id=? AND reserved_stock=0 AND status='active'", sid, key).changes, 'Product missing or reserved');
                log(u, 'Archived product', key);
                return json({ ok: true });
            }
        }
        if (section === 'customers' && (method === 'POST' && !key || method === 'PUT' && key)) {
            permission(u, staff);
            if (key)
                check(one('SELECT 1 FROM customers WHERE store_id=? AND customer_id=?', sid, key), 'Customer not found', 404);
            return json({ id: customer(sid, b, key || undefined) });
        }
        if (section === 'orders' && method === 'POST' && !key) {
            permission(u, staff);
            return json({ id: manualOrder(s, b) });
        }
        if (section === 'audit' && method === 'POST') {
            permission(u, staff);
            return json({ message: audit(sid) });
        }
        if (section === 'alerts' && key && method === 'POST') {
            permission(u, staff);
            check(run("UPDATE alerts SET status='READ' WHERE store_id=? AND alert_id=? AND (audience IS NULL OR audience=? OR ? IN ('Owner','Administrator'))", sid, key,u.role,u.role).changes, 'Alert not found', 404);
            return json({ ok: true });
        }
        if (section === 'assistant' && method === 'POST') {
            const question = str(b.question, 'question', 500), q = question.toLowerCase(), cloud = b.use_provider === true;
            if (cloud) {
                check(!u.demo, 'Use a real workspace for cloud-assisted lookup', 403);
                limit('ai:' + u.id, 30);
            }
            const intent = cloud ? await aiIntent(question) : localIntent(q);
            let from = start, to = end;
            if (/\byesterday\b/.test(q))
                from = to = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
            else if (/\btoday\b/.test(q))
                from = to = now().slice(0, 10);
            else if (/last (7|30|90) days|weekly|monthly/.test(q)) {
                const days = Number(q.match(/last (7|30|90) days/)?.[1] || (/weekly/.test(q) ? 7 : 30));
                to = now().slice(0, 10);
                from = new Date(Date.now() - (days - 1) * 86400000).toISOString().slice(0, 10);
            }
            const o = overview(sid, from, to);
            const money = (n: number) => new Intl.NumberFormat('en', { style: 'currency', currency: s.currency }).format(n);
            let answer = '';
            if (intent === 'inventory') {
                answer = o.atRisk.length ? o.atRisk.slice(0, 5).map(p => p.name + ' has ' + p.available + ' available. ' + (p.reorder === null ? 'No paid sales in 30 days. Review manually.' : 'Suggested reorder: ' + p.reorder + ' units, based on ' + p.units_30d + ' units sold in 30 days.')).join('\n') : 'All active products are above their stock thresholds.';
            }
            else if (intent === 'products')
                answer = o.top.map(p => p.name + ' · ' + p.units + ' sold · ' + money(p.sales)).join('\n') || 'No paid order lines in this period.';
            else if (intent === 'customers')
                answer = clients(sid).slice(0, 5).map(c => c.name + ' · ' + money(c.spent) + ' lifetime paid orders').join('\n') || 'No customers yet.';
            else if (intent === 'sales')
                answer = 'From ' + from + ' to ' + to + ', paid revenue was ' + money(o.current[0]) + ' across ' + o.current[1] + ' total orders. Average paid order value was ' + money(o.current[3]) + '. The previous equal period generated ' + money(o.prev[0]) + '.';
            else if (intent === 'orders')
                answer = o.pending + ' orders are awaiting payment verification.';
            else
                answer = 'I can look up sales, best-selling products, customer value, pending orders and stock recommendations. Choose a question about one of those records.';
            return json({ answer, source: s.store_name + ' · local database', mode: cloud ? aiInfo().provider + ' · validated lookup' : 'Deterministic lookup' });
        }
        if (section === 'webhook' && method !== 'GET') {
            permission(u, admins);
            check(!u.demo, 'Unavailable in demo', 403);
            if (method === 'POST')
                configureHook(sid, b.secret);
            else if (method === 'DELETE')
                run('DELETE FROM webhook_keys WHERE store_id=?', sid);
            else
                throw new HttpError(405, 'Unsupported method');
            return json({ ok: true });
        }
        if (['connections', 'sync', 'workflows'].includes(section) && method !== 'GET') {
            permission(u, admins);
            check(!u.demo, 'Create a real workspace to connect external providers', 403);
            if (section === 'connections' && method === 'POST')
                return json({ message: await connect(sid, b) });
            if (section === 'connections' && method === 'DELETE') {
                tx(() => { run('DELETE FROM store_connections WHERE store_id=? AND provider=?', sid, key); if (key !== 'n8n') {
                    run('DELETE FROM webhook_keys WHERE store_id=?', sid);
                    run("UPDATE stores SET platform='Local' WHERE store_id=?", sid);
                } });
                return json({ ok: true });
            }
            if (section === 'sync' && method === 'POST')
                return json({ message: await sync(s) });
            if (section === 'workflows' && key && method === 'POST') {
                check(typeof b.active === 'boolean', 'Specify active state');
                return json({ active: await toggleWorkflow(sid, key, b.active) });
            }
        }
        throw new HttpError(404, 'Route not found');
    }
    catch (e) {
        const known = e instanceof HttpError;
        json({ error: known ? e.message : 'The operation could not be completed. Check the input and retry.' }, known ? e.status : 500);
    }
});
if (!process.env.RELAY_TEST) {
    const host = process.env.HOST || '127.0.0.1';
    const port = Number(process.env.PORT || 4173);
    const automaticPort = host === '127.0.0.1' && !process.env.PORT && !process.env.PUBLIC_ORIGIN;
    let retried = false;
    server.on('error', (error: NodeJS.ErrnoException) => {
        if (error.code === 'EADDRINUSE' && automaticPort && !retried) {
            retried = true;
            console.log('Port 4173 is occupied. Selecting a free local port.');
            server.listen(0, host);
            return;
        }
        console.error('Relay could not start: ' + error.message);
        process.exitCode = 1;
    });
    server.once('listening', () => {
        startRecoveryWorker();
        const address = server.address();
        if (address && typeof address === 'object') {
            process.env.PORT = String(address.port);
            const hostname = host.includes(':') ? '[' + host + ']' : host;
            console.log('Relay is running at http://' + hostname + ':' + address.port);
        }
    });
    server.listen(port, host);
}
