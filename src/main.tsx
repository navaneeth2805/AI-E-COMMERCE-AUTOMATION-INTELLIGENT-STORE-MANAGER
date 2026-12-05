import Operations, {operationsNav} from './Operations';
import { requestedProvider } from './IntegrationSetup';
import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { LayoutDashboard, ShoppingBag, Package, Layers3, Users, ChartNoAxesCombined, Workflow, PlugZap, Sparkles, Settings2, Store, Bell, ChevronDown, ChevronRight, Menu, X, LogOut, ArrowRight, CalendarDays, Download, PanelLeft, FileText, Activity, Command, ArrowUpRight, Box, ShieldCheck } from 'lucide-react';
import { api, Row, CsvDownload, Modal } from './common';
import { Dashboard } from './Dashboard';
import Workspace from './Workspace';
import AccountLink from './AccountLink';
import './style.css';
const groups: [
    string,
    [
        string,
        string,
        typeof Store
    ][]
][] = [['Workspace', [['dashboard', 'Overview', LayoutDashboard], ['analytics', 'Analytics', ChartNoAxesCombined], ['reports', 'Reports', FileText]]], ['Commerce', [['orders', 'Orders', ShoppingBag], ['products', 'Products', Package], ['inventory', 'Inventory', Layers3], ['customers', 'Customers', Users]]], ['Intelligence', [['automation', 'Automations', Workflow], ['ai-assistant', 'Store assistant', Sparkles], ['integrations', 'Integrations', PlugZap]]], ['Operations', operationsNav], ['Administration', [['stores', 'Stores', Store], ['team', 'Team', Users], ['settings', 'Settings', Settings2]]]];
const all = [...groups.flatMap(g => g[1]), ['notifications', 'Notifications', Bell] as [
        string,
        string,
        typeof Store
    ]];
const date = (n: number) => new Date(Date.now() - n * 86400000).toISOString().slice(0, 10);
function Brand() { return <div className="brand"><img src="/mark.svg" alt=""/><span>Relay<span className="brandperiod">.</span></span></div>; }
function Auth({ success }: {
    success: (v: Row) => void;
}) {
    const provider = requestedProvider();
    const [reg, R] = useState(location.pathname === '/register'), [busy, B] = useState(''), [err, E] = useState('');
    async function enter(mode: string, b: Row = {}) { B(mode); E(''); try {
        success(await api('auth/' + mode, 'POST', b));
    }
    catch (e) {
        E((e as Error).message);
    }
    finally {
        B('');
    } }
    return <main className="authpage"><div className="authbrand"><Brand /></div><section className="authstory"><div className="orbital" aria-hidden="true"><div className="orb o1"/><div className="orb o2"/><div className="orb o3"/><div className="orb o4"/><div className="orbcore"><Layers3 size={48}/></div></div><div className="storytext"><span className="kicker">COMMERCE WORKSPACE</span><h1>Your store,<br />in focus.</h1><p>Track orders, understand stock levels and run your store automations in one place.</p></div></section><section className="authcard"><span className="eyebrow"><i className="dot purple"/> STORE OPERATIONS</span><h2>{reg ? 'Create your workspace' : 'Welcome to Relay'}</h2><p>{provider ? 'Continue to '+provider+' setup in your live workspace.' : reg ? 'Start with your first organization and store.' : 'Sign in to your store workspace.'}</p><form className="form" onSubmit={e => { e.preventDefault(); enter(reg ? 'register' : 'login', Object.fromEntries(new FormData(e.currentTarget))); }}>{reg && <><label>Your name<input name="name" required autoComplete="name"/></label><label>Organization<input name="organization" required autoComplete="organization"/></label></>}<label>Email address<input type="email" name="email" autoComplete="email" required/></label><label>Password<input name="password" type="password" minLength={reg ? 12 : 1} maxLength={256} autoComplete={reg ? 'new-password' : 'current-password'} required placeholder={reg ? 'At least 12 characters' : ''}/></label>{err && <p className="error" role="alert">{err}</p>}<button className="primary" disabled={!!busy}>{busy && busy !== 'demo' ? 'Opening…' : reg ? 'Create account' : 'Sign in'}<ArrowRight size={16}/></button></form>{!reg && <a className="recover" href="/forgot-password">Forgot password?</a>}{!provider && <button className="demoBtn" disabled={!!busy} onClick={() => enter('demo')}><Activity size={16}/>{busy === 'demo' ? 'Preparing demo…' : 'Explore demo store'}<ArrowUpRight size={14}/></button>}<button className="authswitch" onClick={() => { R(!reg); E(''); history.replaceState({}, '', (reg ? '/login' : '/register') + location.search); }}>{reg ? 'Already registered? Sign in' : 'New to Relay? Create an account'}</button></section></main>;
}
function App() {
    const [w, W] = useState<Row | null>(null), [booting, Boot] = useState(true), [initErr, IE] = useState(''), [sid, S] = useState(''), [page, P] = useState(location.pathname.slice(1) || 'dashboard'), [open, O] = useState(false), [collapse, Collapse] = useState(false), [days, Days] = useState('30'), [dates, F] = useState([date(29), date(0)]), [custom, Cus] = useState(false), [ver, V] = useState(0), [result, Result] = useState<{
        key: string;
        value: Row;
    } | null>(null), [err, Err] = useState(''), [toast, T] = useState('');
    const assign = (v: Row) => { W(v); S(old => v.stores.some((s: Row) => s.store_id === old) ? old : v.stores[0]?.store_id || ''); };
    async function boot() { Boot(true); try {
        assign(await api('workspace'));
        IE('');
    }
    catch (e) {
        if ((e as Error).message !== 'Sign in to continue')
            IE((e as Error).message);
    }
    finally {
        Boot(false);
    } }
    useEffect(() => { boot(); const pop = () => { P(location.pathname.slice(1) || 'dashboard'); O(false); }; addEventListener('popstate', pop); return () => removeEventListener('popstate', pop); }, []);
    useEffect(() => { if (!toast)
        return; const t = setTimeout(() => T(''), 4000); return () => clearTimeout(t); }, [toast]);
    const query = '?start=' + dates[0] + '&end=' + dates[1], stateKey = sid + query + ':' + ver;
    useEffect(() => { if (!sid || !w)
        return; let alive = true; Err(''); api('stores/' + sid + '/overview' + query).then(v => { if (alive)
        Result({ key: stateKey, value: v }); }).catch(e => { if (alive)
        Err(e.message); }); return () => { alive = false; }; }, [stateKey, !!w]);
    const go = (to: string) => { P(to); history.pushState({}, '', '/' + to); O(false); window.scrollTo(0, 0); };
    const logout = async (reg = false) => { try {
        await api('auth/logout', 'POST', {});
        W(null);
        S('');
        Result(null);
        P(reg ? 'register' : 'login');
        history.pushState({}, '', reg ? '/register' : '/login');
    }
    catch (e) {
        T((e as Error).message);
    } };
    if (booting)
        return <div className="splash"><Brand /><span>Opening workspace…</span></div>;
    if (initErr)
        return <div className="splash"><Brand /><p>{initErr}</p><button onClick={boot}>Retry</button></div>;
    const provider = requestedProvider();
    const integrationAuth = provider && ['login', 'register'].includes(page);
    if (!w || (w.user.demo && integrationAuth))
        return <Auth success={v => {
            if (integrationAuth && !v.user.demo) {
                location.replace('/integrations?connect=' + encodeURIComponent(provider!));
                return;
            }
            assign(v);
            go('dashboard');
        }}/>;
    const s = w.stores.find((x: Row) => x.store_id === sid), o = result?.key === stateKey ? result.value : null;
    const current = all.find(x => x[0] === page)?.[0] || 'dashboard', label = all.find(x => x[0] === current)![1];
    const showDate = ['dashboard', 'analytics', 'reports', 'ai-assistant','profit'].includes(current);
    const refresh = () => V(x => x + 1);
    const changeDays = (v: string) => { if (v === 'custom') {
        Cus(true);
        return;
    } Days(v); F([date(+v - 1), date(0)]); };
    return <div className={'shell ' + (collapse ? 'collapsed ' : '') + (open ? 'opened' : '')}>{open && <button className="scrim" aria-label="Close navigation" onClick={() => O(false)}/>}<aside><header><Brand /><button className="icon mob" onClick={() => O(false)} aria-label="Close menu"><X size={16}/></button></header><div className="storeselect"><div className="storeico"><Store size={17}/></div><div><small>Active store</small><b>{s?.store_name}</b></div><ChevronDown size={13}/><select aria-label="Active store" value={sid} onChange={e => { S(e.target.value); O(false); }}>{w.stores.map((x: Row) => <option key={x.store_id} value={x.store_id}>{x.store_name}</option>)}</select></div>
 <nav>{groups.map(([group, links]) => <div className="navgroup" key={group}><small>{group}</small>{links.filter(([k]) => k !== 'team' || ['Owner', 'Administrator'].includes(w.user.role)).map(([key, name, Icon]) => <a className={current === key ? 'selected' : ''} href={'/' + key} title={name} key={key} onClick={e => { e.preventDefault(); go(key); }}><Icon size={17}/><span>{name}</span>{current === key && <i />}</a>)}</div>)}</nav><footer><div className="avatar">{w.user.name.split(' ').map((v: string) => v[0]).slice(0, 2).join('').toUpperCase()}</div><div><b>{w.user.name}</b><small>{w.user.role}</small></div><button className="icon" aria-label="Sign out" title="Sign out" onClick={() => logout()}><LogOut size={16}/></button></footer></aside>
 <main className="workspace"><header className="topbar"><div className="crumb"><button className="icon desktop" aria-label="Toggle sidebar" onClick={() => Collapse(!collapse)}><PanelLeft size={16}/></button><button className="icon mob" aria-label="Open menu" onClick={() => O(true)}><Menu size={19}/></button><em /><span>Workspace</span><ChevronRight size={13}/><b>{label}</b></div><div className="actions">{!!w.user.demo && <button className="demotag" title="Create your own workspace" onClick={() => logout(true)}><i />Demo store</button>}<button className="bell" aria-label="Notifications" onClick={() => go('notifications')}><Bell size={17}/></button></div></header>
 <div className="canvas">{showDate && <div className="daterow"><div className="eyebrow"><i className="dot purple"/>{current === 'dashboard' ? 'COMMAND CENTER' : label.toUpperCase()}</div><label className="datepick"><CalendarDays size={14}/><select aria-label="Reporting period" value={days} onChange={e => changeDays(e.target.value)}><option value="7">Last 7 days</option><option value="30">Last 30 days</option><option value="90">Last 90 days</option><option value="custom">Custom range</option></select></label></div>}
 {current === 'dashboard' && <div className="pageheading"><div><h1>Store overview<span className="titleperiod">.</span></h1><p>Sales, inventory and activity across {s?.store_name}.</p></div><button disabled={!o} onClick={() => o && CsvDownload('store-overview', ['date', 'revenue', 'orders'], o.series)}><Download size={15}/> Export report</button></div>}
 {err ? <div className="error" role="alert">{err} <button onClick={refresh}>Retry</button></div> : !s || !o ? <div className="panel empty" aria-live="polite">Loading store data…</div> : current === 'dashboard' ? <Dashboard o={o} s={s} go={go}/> : operationsNav.some(n=>n[0]===current) ? <Operations key={sid+':'+current} page={current} store={s} role={w.user.role} query={query} notify={T}/> : <Workspace key={sid + ':' + current} page={current} o={o} w={w} s={s} go={go} refresh={refresh} update={async () => assign(await api('workspace'))} notify={T} query={query}/>}</div></main>
 {toast && <div role="status" className="toast">{toast}<button aria-label="Dismiss" className="icon" onClick={() => T('')}><X size={14}/></button></div>}
 {custom && <Modal title="Reporting period" close={() => Cus(false)}><form className="form" onSubmit={e => { e.preventDefault(); const v = new FormData(e.currentTarget), a = String(v.get('start')), b = String(v.get('end')); if (b < a || Date.parse(b) - Date.parse(a) > 365 * 86400000) {
        T('Choose a range of 1–366 days');
        return;
    } F([a, b]); Days('custom'); Cus(false); }}><label>From<input type="date" name="start" defaultValue={dates[0]} required/></label><label>Through<input type="date" name="end" defaultValue={dates[1]} required/></label><button className="primary">Apply range</button></form></Modal>}</div>;
}
createRoot(document.getElementById('root')!).render(['/forgot-password', '/reset-password', '/verify-email'].includes(location.pathname) ? <AccountLink /> : <App />);
