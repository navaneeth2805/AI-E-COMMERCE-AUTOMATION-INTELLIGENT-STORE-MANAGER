import { IntegrationSetup, providerNames, requestedProvider, type Provider } from './IntegrationSetup';
import React, { useEffect, useRef, useState } from 'react';
import { Plus, Download, Upload, Play, RefreshCw, Box, PlugZap, Workflow, Sparkles, Send, ShieldCheck, Store, Settings2, ArrowUpRight, Trash2, ClipboardList } from 'lucide-react';
import { api, Field, Form, Row, GridTable, Table, Modal, Badge, cash, shortDate, CsvDownload, parseCsv, Empty } from './common';
import { Revenue, ProductGlyph } from './Dashboard';
export const storeFields = (r?: Row): Field[] => [{ key: 'name', label: 'Store name', value: r?.store_name }, { key: 'currency', label: 'Currency code', value: r?.currency || 'USD' }, { key: 'timezone', label: 'IANA timezone', value: r?.timezone || 'UTC' }];
const productKeys = ['sku', 'name', 'category', 'supplier', 'price', 'cost', 'stock_on_hand', 'reorder_threshold', 'safety_stock', 'lead_time_days', 'max_stock'];
function productFields(p: Row = {}): Field[] { const labels = ['SKU', 'Product name', 'Category', 'Supplier', 'Selling price', 'Unit cost', 'Stock on hand', 'Reorder threshold', 'Safety stock', 'Lead time (days)', 'Maximum stock']; return productKeys.map((key, i) => ({ key, label: labels[i], type: i < 4 ? 'text' : 'number', min: 0, step: i === 4 || i === 5 ? '0.01' : '1', required: ![2, 3, 5, 10].includes(i), value: p[key] ?? ['', '', 'General', '', 0, '', 0, 10, 3, 7, ''][i] })); }
const customerFields = (p: Row = {}): Field[] => [{ key: 'name', label: 'Customer name', value: p.name }, { key: 'email', label: 'Email', type: 'email', value: p.email }, { key: 'phone', label: 'Phone', required: false, value: p.phone }, { key: 'marketing_consent', label: 'Marketing consent', options: [['no', 'No consent'], ['yes', 'Consent recorded']], value: p.marketing_consent ? 'yes' : 'no' }, { key: 'suppressed', label: 'Marketing suppression', options: [['no', 'Standard'], ['yes', 'Suppress all marketing']], value: p.suppressed ? 'yes' : 'no' }];
export default function Workspace({ page, s, w, o, go, refresh, update, notify, query }: {
    page: string;
    s: Row;
    w: Row;
    o: Row;
    go: (v: string) => void;
    refresh: () => void;
    update: () => Promise<void>;
    notify: (v: string) => void;
    query: string;
}) {
    const base = 'stores/' + s.store_id + '/', currency = s.currency, canManage = ['Owner', 'Administrator', 'Manager'].includes(w.user.role), canWrite = w.user.role !== 'Viewer', admin = ['Owner', 'Administrator'].includes(w.user.role);
    const [data, D] = useState<Row[]>([]), [aux, A] = useState<Row[]>([]), [extra, E] = useState<Row[]>([]), [error, Err] = useState(''), [loading, L] = useState(true), [busy, B] = useState(false), [modal, M] = useState<React.ReactNode>(null), [version, V] = useState(0), [q, Q] = useState(''), [chats, C] = useState<Row[]>([]), [cloud, Cloud] = useState(false);
    const [setup, setSetup] = useState<Provider | null>(() => page === 'integrations' ? requestedProvider() : null);
    function closeSetup() {
        setSetup(null);
        const url = new URL(location.href);
        url.searchParams.delete('connect');
        history.replaceState({}, '', url);
    }
    const upload = useRef<HTMLInputElement>(null);
    const close = () => M(null), reload = () => { V(v => v + 1); refresh(); };
    useEffect(() => {
        let valid = true;
        Err('');
        L(true);
        D([]);
        A([]);
        E([]);
        M(null);
        const routes: Record<string, string[]> = { products: ['products'], orders: ['orders', 'products', 'customers'], customers: ['customers'], inventory: ['inventory', 'movements'], notifications: ['alerts'], automation: ['executions', 'connections'], integrations: ['connections'], team: [], reports: [], analytics: [], stores: [], settings: [], 'ai-assistant': ['assistant-config'] };
        (async () => { const results = page === 'team' ? [await api('team')] : await Promise.all((routes[page] || []).map(p => api(base + p))); if (valid) {
            D(page === 'ai-assistant' ? [results[0]] : results[0] || []);
            A(results[1] || []);
            E(results[2] || []);
        } })().catch(e => { if (valid)
            Err(e.message); }).finally(() => { if (valid)
            L(false); });
        return () => { valid = false; };
    }, [page, base, version]);
    function form(title: string, fields: Field[], action: (b: Row) => Promise<unknown>, submit = 'Save') { M(<Modal title={title} close={close}><Form fields={fields} close={close} submit={submit} action={async (b) => { await action(b); reload(); }}/></Modal>); }
    async function act(fn: () => Promise<unknown>) { B(true); Err(''); try {
        await fn();
    }
    catch (e) {
        Err((e as Error).message);
    }
    finally {
        B(false);
    } }
    function editP(p?: Row) { form(p ? 'Edit product' : 'Add product', productFields(p), async (b) => { await api(base + 'products' + (p ? '/' + encodeURIComponent(p.product_id) : ''), p ? 'PUT' : 'POST', b); notify('Product saved'); }); }
    function editC(p?: Row) { form(p ? 'Edit customer' : 'Add customer', customerFields(p), async (b) => { await api(base + 'customers' + (p ? '/' + encodeURIComponent(p.customer_id) : ''), p ? 'PUT' : 'POST', { ...b, marketing_consent: b.marketing_consent === 'yes', suppressed: b.suppressed === 'yes' }); notify('Customer saved'); }); }
    const exportProducts = () => CsvDownload('products', productKeys, data);
    async function ask(question: string) { if (!question.trim() || busy)
        return; Q(''); await act(async () => { const r = await api(base + 'assistant' + query, 'POST', { question, use_provider: cloud }); C(x => [...x, { question, ...r }]); }); }
    const btn = (label: string, Icon: typeof Plus, click: () => void, primary = false) => <button className={primary ? 'primary' : ''} disabled={busy} onClick={click}><Icon size={15}/>{label}</button>;
    const heading = (title: string, sub: string, actions?: React.ReactNode) => <div className="pageheading"><div><h1>{title}</h1><p>{sub}</p></div><div className="actions">{actions}</div></div>;
    const head: Record<string, [
        string,
        string
    ]> = { products: ['Products', 'Manage your catalog, pricing and suppliers.'], inventory: ['Inventory', 'Track available stock and review reorder estimates.'], orders: ['Orders', 'Review order details, payment and fulfillment.'], customers: ['Customers', 'Manage customer profiles and marketing preferences.'], notifications: ['Notifications', 'Review alerts generated by your store workflows.'], automation: ['Automation center', 'Run inventory checks and inspect workflow executions.'], integrations: ['Integrations', 'Connect your store and automation providers.'], stores: ['Stores', 'Manage the stores in your organization.'], settings: ['Workspace settings', 'Manage your active store and organization.'], team: ['Team', 'Manage organization members and their access.'], analytics: ['Analytics', 'Explore revenue and product performance.'], reports: ['Reports', 'Export the selected period for further analysis.'], 'ai-assistant': ['Store assistant', 'Ask questions about records in your active store.'] };
    let actions: React.ReactNode, content: React.ReactNode;
    switch (page) {
        case 'products':
            actions = <>{btn('Export', Download, exportProducts)}{canManage && <>{btn('Import', Upload, () => upload.current?.click())}{btn('Add product', Plus, () => editP(), true)}</>}</>;
            content = <><input hidden type="file" accept=".csv,text/csv" ref={upload} onChange={async (e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f)
                await act(async () => { if (f.size > 2e6)
                    throw new Error('CSV exceeds 2 MB'); const v = await api(base + 'products/import', 'POST', { products: parseCsv(await f.text()) }); notify(v.count + ' rows imported'); reload(); }); }}/><GridTable data={data} placeholder="Search name or SKU…" filters={[['category', [...new Set(data.map(p => p.category))]]]} cols={[['Product', r => <div className="productcell"><ProductGlyph category={r.category}/><span>{r.name}<small>{r.sku}</small></span></div>], ['Category', r => r.category], ['Price', r => cash(r.price, currency)], ['Available', r => r.available], ['Stock status', r => <Badge value={r.health}/>], ...(canManage ? [['Actions', (r: Row) => <div className="actions"><button onClick={() => editP(r)}>Edit</button><button aria-label={'Archive ' + r.name} onClick={() => form('Archive ' + r.name + '?', [], () => api(base + 'products/' + encodeURIComponent(r.product_id), 'DELETE', {}), 'Archive product')}><Trash2 size={13}/></button></div>]] as [
                    string,
                    (r: Row) => React.ReactNode
                ][] : [])]}/></>;
            break;
        case 'inventory':
            actions = canWrite && btn('Run inventory audit', Play, () => act(async () => { notify((await api(base + 'audit', 'POST', {})).message); reload(); }), true);
            content = <><GridTable data={data} filters={[['health', [...new Set(data.map(r => r.health))]]]} cols={[['Product', r => r.name], ['Available', r => r.available], ['Reserved', r => r.reserved_stock], ['Status', r => <Badge value={r.health}/>], ['Days left', r => r.days ?? 'No sales history'], ['Suggested reorder', r => r.reorder ?? 'Manual review']]}/><section className="panel"><div className="panelhead"><h2>Inventory movements</h2></div><Table data={aux.slice(0, 15)} cols={[['SKU', r => r.ref], ['Movement', r => r.event_type], ['Unit change', r => r.quantity_change], ['Recorded', r => r.ts]]}/></section></>;
            break;
        case 'customers':
            actions = canWrite && btn('Add customer', Plus, () => editC(), true);
            content = <GridTable data={data} placeholder="Search customers…" cols={[['Name', r => r.name], ['Email', r => r.email], ['Orders', r => r.purchases], ['Lifetime value', r => cash(r.spent, currency)], ['Marketing', r => r.suppressed ? 'Suppressed' : r.marketing_consent ? 'Consented' : 'No consent']]} onRow={canWrite ? editC : undefined}/>;
            break;
        case 'orders':
            actions = canWrite && btn('Create order', Plus, () => { if (!aux.length) {
                notify('Add a product before creating an order');
                return;
            } form('Create pending order', [{ key: 'product_id', label: 'Product', options: aux.map(p => [p.product_id, p.name + ' · ' + p.sku]) }, { key: 'quantity', label: 'Quantity', type: 'number', min: 1, value: 1 }, { key: 'customer_id', label: 'Customer', options: [['', 'Guest'], ...extra.map(p => [p.customer_id, p.name] as [
                            string,
                            string
                        ])] }], b => api(base + 'orders', 'POST', { customer_id: b.customer_id, items: [{ product_id: b.product_id, quantity: b.quantity }] }), 'Create pending order'); }, true);
            content = <GridTable data={data} filters={[['payment_status', [...new Set(data.map(r => r.payment_status))]]]} cols={[['Order', r => r.order_id], ['Customer', r => r.customer], ['Date', r => shortDate(r.order_date)], ['Payment', r => <Badge value={r.payment_status}/>], ['Fulfillment', r => r.fulfillment_status], ['Total', r => cash(r.total, currency)]]} onRow={r => act(async () => { const detail = await api(base + 'orders/' + encodeURIComponent(r.order_id)); M(<Modal title={'Order ' + r.order_id} close={close}><p>{r.customer} · {shortDate(r.order_date)} · {cash(r.total, currency)}</p><Badge value={r.payment_status}/><Table data={detail.items} cols={[['SKU', i => i.sku], ['Quantity', i => i.quantity], ['Unit price', i => cash(i.price, currency)]]}/></Modal>); })}/>;
            break;
        case 'notifications':
            content = <GridTable data={data} cols={[['Alert', r => r.alert_type], ['Product', r => r.payload.name], ['Available', r => r.payload.available], ['Status', r => <Badge value={r.status}/>], ['Action', r => canWrite && r.status === 'OPEN' ? <button onClick={() => act(async () => { await api(base + 'alerts/' + r.alert_id, 'POST', {}); reload(); })}>Mark read</button> : '—']]}/>;
            break;
        case 'automation':
            content = <><div className="cards2"><div className="panel feature"><span className="featureicon"><ClipboardList /></span><h2>Inventory audit</h2><p>Classify stock, calculate reorder quantities and create one alert per status, SKU and day.</p>{canWrite && btn('Run audit', Play, () => act(async () => { notify((await api(base + 'audit', 'POST', {})).message); reload(); }), true)}</div><div className="panel feature"><span className="featureicon"><Workflow /></span><h2>n8n workflows</h2><p>{aux.some(c => c.provider === 'n8n') ? 'Inspect and manage workflows from the verified n8n instance.' : 'Connect a dedicated n8n instance to manage remote workflows.'}</p>{admin && btn(aux.some(c => c.provider === 'n8n') ? 'View workflows' : 'Configure n8n', PlugZap, () => { if (!aux.some(c => c.provider === 'n8n'))
                return go('integrations'); act(async () => { const ws = await api(base + 'workflows'); M(<Modal title="n8n workflows" close={close}><Table data={ws} cols={[['Name', i => i.name], ['State', i => i.active ? 'Active' : 'Inactive'], ['Action', i => <button onClick={() => act(async () => { await api(base + 'workflows/' + encodeURIComponent(i.id), 'POST', { active: !i.active }); close(); notify('Workflow state confirmed'); })}>{i.active ? 'Deactivate' : 'Activate'}</button>]]}/></Modal>); }); })}</div></div><h2>Execution history</h2><GridTable data={data} cols={[['Workflow', r => r.workflow], ['Status', r => <Badge value={r.status}/>], ['Result', r => r.detail], ['Time', r => new Date(r.ts).toLocaleString()]]}/></>;
            break;
        case 'integrations':
            content = <>{!admin && <div className="notice">An owner or administrator can connect providers for this store.</div>}<div className="cards2">{providerNames.map((p, i) => { const c = data.find(x => x.provider === p); return <article key={p} className="panel feature"><span className={'featureicon icon' + i}>{[<ShoppingIcon />, <Store />, <PlugZap />, <Workflow />][i]}</span><div className="between"><h2>{p}</h2><Badge value={c ? 'Verified' : 'Available'}/></div><p>{c ? c.endpoint : ['Import products, customers and orders from Shopify Admin.', 'Synchronize tracked stock and WooCommerce orders.', 'Read a store snapshot from your HTTPS API.', 'Manage workflows through a dedicated instance.'][i]}</p>{admin && <div className="actions">{btn(c ? 'Verify again' : 'Connect', ShieldCheck, () => setSetup(p))}{c && p !== 'n8n' && btn('Sync now', RefreshCw, () => act(async () => { notify((await api(base + 'sync', 'POST', {})).message); reload(); }))}{c && btn('Disconnect', Trash2, () => form('Disconnect ' + p + '?', [], () => api(base + 'connections/' + encodeURIComponent(p), 'DELETE', {}), 'Disconnect'))}</div>}{c && p !== 'n8n' && admin && <div className="hooksetup"><small>Signed event receiver</small>{c.hook_enabled ? <><code>{location.origin + '/api/webhooks/store/' + s.store_id}</code><button onClick={() => form('Disable webhook?', [], () => api(base + 'webhook', 'DELETE', {}), 'Disable')}>Disable receiver</button></> : <button onClick={() => form('Enable signed events', [{ key: 'secret', type: 'password', label: 'Signing secret (at least 32 characters)' }], b => api(base + 'webhook', 'POST', b), 'Enable receiver')}>Configure webhook</button>}</div>}{c?.last_sync && <small>Last sync {new Date(c.last_sync).toLocaleString()}</small>}</article>; })}</div>{setup && admin && <IntegrationSetup provider={setup} demo={Boolean(w.user.demo)} store={s} connection={data.find(c => c.provider === setup)} close={closeSetup} saved={() => { notify(setup + ' connection verified'); reload(); }}/>}</>;
            break;
        case 'stores':
            actions = canManage && btn('Add store', Plus, () => form('Add store', storeFields(), async (b) => { await api('stores', 'POST', b); await update(); }), true);
            content = <GridTable data={w.stores} cols={[['Store', r => r.store_name], ['Platform', r => r.platform], ['Currency', r => r.currency], ['Timezone', r => r.timezone], ['Actions', r => canManage ? <div className="actions"><button onClick={() => form('Edit store', storeFields(r), async (b) => { await api('stores/' + r.store_id, 'PUT', b); await update(); })}>Edit</button>{w.user.role === 'Owner' && w.stores.length > 1 && <button onClick={() => form('Remove store and its records', [{ key: 'confirm', label: 'Type ' + r.store_name + ' to confirm' }], async (b) => { await api('stores/' + r.store_id, 'DELETE', b); await update(); }, 'Remove store')}>Remove</button>}</div> : '—']]}/>;
            break;
        case 'settings':
            content = <div className="cards2"><div className="panel feature"><Settings2 /><h2>{w.user.organization}</h2><p>{w.user.name} · {w.user.role}</p><p>{!w.user.demo && (w.user.verified_at ? 'Email verified' : <button onClick={() => act(async () => notify((await api('auth/send-verification', 'POST', {})).message))}>Send verification email</button>)}</p><label>Organization<select value={w.user.org_id} onChange={e => act(async () => { await api('organizations/switch', 'POST', { id: e.target.value }); await update(); })}>{w.organizations.map((r: Row) => <option value={r.id} key={r.id}>{r.name}</option>)}</select></label>{!w.user.demo && btn('Create organization', Plus, () => form('Create organization', [{ key: 'name', label: 'Organization name' }, ...storeFields().map((f, i) => i === 0 ? { ...f, key: 'store' } : f).filter(f => f.key !== 'timezone')], async (b) => { await api('organizations', 'POST', b); await update(); }))}</div><div className="panel feature"><Store /><h2>{s.store_name}</h2><p>{s.currency} · {s.timezone} · {s.platform}</p>{btn('Manage stores', ArrowUpRight, () => go('stores'))}</div></div>;
            break;
        case 'team':
            actions = w.user.role === 'Owner' && !w.user.demo && btn('Add or update member', Plus, () => form('Add a registered user', [{ key: 'email', type: 'email', label: 'Account email' }, { key: 'role', label: 'Role', options: ['Viewer', 'Staff', 'Manager', 'Administrator'].map(v => [v, v]) }], b => api('team', 'POST', b)), true);
            content = <GridTable data={data} cols={[['Name', r => r.name], ['Email', r => r.email], ['Role', r => r.role]]}/>;
            break;
        case 'analytics':
        case 'reports':
            actions = btn('Export CSV', Download, () => CsvDownload('store-performance', ['date', 'revenue', 'orders'], o.series));
            content = <><Revenue series={o.series} currency={currency}/><section className="panel"><div className="panelhead"><h2>Product performance</h2><button onClick={() => CsvDownload('product-sales', ['sku', 'name', 'category', 'units', 'sales'], o.top)}>Export products</button></div><Table data={o.top} cols={[['Product', r => r.name], ['Category', r => r.category], ['Units', r => r.units], ['Paid sales', r => cash(r.sales, currency)]]}/></section>{page === 'reports' && btn('Print report / save PDF', Download, () => window.print())}</>;
            break;
        case 'ai-assistant':
            content = <section className="panel assistant"><div className="intelicon"><Sparkles /></div><h2>Ask about {s.store_name}</h2><p>Read-only answers from your store records. Ask about a reporting period, sales or stock.</p>{data[0]?.provider && <label className="aimode"><input type="checkbox" checked={cloud} onChange={e => Cloud(e.target.checked)}/> Send my question to {data[0].provider} to select a lookup</label>}<div className="suggestions">{['Which products need reordering?', 'What are my sales?', 'Show my best-selling products', 'Which orders need attention?'].map(v => <button key={v} onClick={() => ask(v)}>{v}</button>)}</div>{chats.map((c, i) => <div key={i} className="chat"><strong>{c.question}</strong><p>{c.answer}</p><small>{c.source} · {c.mode}</small></div>)}<form className="ask" onSubmit={e => { e.preventDefault(); ask(q); }}><input aria-label="Store question" placeholder="Ask a store question…" value={q} onChange={e => Q(e.target.value)} maxLength={500}/><button className="primary" disabled={!q.trim() || busy}><Send size={15}/> Ask</button></form></section>;
            break;
        default: content = <Empty>Choose a page from the navigation.</Empty>;
    }
    const meta = head[page] || ['Workspace', ''];
    return <>{heading(meta[0], meta[1], actions)}{error && <div className="error" role="alert">{error} <button onClick={() => V(v => v + 1)}>Retry</button></div>}{loading ? <div className="panel empty">Loading records…</div> : <div className="stack">{content}</div>}{modal}</>;
}
function ShoppingIcon() { return <Box />; }
