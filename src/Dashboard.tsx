import React, { useState } from 'react';
import { ArrowDownRight, ArrowUpRight, ArrowRight, Box, Users, ShoppingBag, Wallet, ChartNoAxesCombined, Sparkles, TriangleAlert, AudioLines, Lamp, Backpack, Keyboard, Package, Activity, ChevronRight } from 'lucide-react';
import { type Row, cash, shortDate, Table, Badge, Empty } from './common';
const metrics = ['Total revenue', 'Total orders', 'Active customers', 'Avg. order value'], icons = [Wallet, ShoppingBag, Users, ChartNoAxesCombined], colors = ['lavender', 'blue', 'teal', 'peach'];
function linePoints(nums: number[], width: number, height: number) { const max = Math.max(1, ...nums), min = Math.min(0, ...nums); return nums.map((v, i) => [i * width / Math.max(1, nums.length - 1), height - (v - min) / (max - min) * height]); }
function curve(p: number[][]) { if (!p.length)
    return ''; let d = 'M' + p[0].join(' '); for (let i = 1; i < p.length; i++) {
    const a = p[i - 1], b = p[i], mid = (a[0] + b[0]) / 2;
    d += ' C' + mid + ' ' + a[1] + ' ' + mid + ' ' + b[1] + ' ' + b.join(' ');
} return d; }
export function Revenue({ series, currency }: {
    series: Row[];
    currency: string;
}) {
    const [measure, M] = useState('revenue'), [hover, H] = useState<number | null>(null);
    const width = 600, height = 152, vals = series.map(d => Number(d[measure])), ceiling = Math.max(...vals, 1);
    const n = Math.pow(10, Math.floor(Math.log10(ceiling)));
    const max = Math.ceil(ceiling / n * 2) / 2 * n;
    const pts = vals.map((v, i) => [i * width / Math.max(1, vals.length - 1), height - height * v / max]), d = curve(pts);
    const value = vals.reduce((a, b) => a + b, 0);
    return <section className="panel revenue"><div className="panelhead"><div><h2>Revenue performance</h2><p>Store performance over time</p></div><select aria-label="Chart metric" value={measure} onChange={e => { M(e.target.value); H(null); }}><option value="revenue">Revenue</option><option value="orders">Orders</option></select></div><div className="chartcaption"><b>{measure === 'revenue' ? cash(value, currency) : value.toLocaleString()}</b><span><i className="dot purple"/>{measure === 'revenue' ? 'Paid revenue' : 'Order volume'}</span></div>
 <div className="chartarea"><div className="axis">{[1, .75, .5, .25, 0].map((v, i) => <span key={i}>{new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 }).format(v * max)}</span>)}</div><div className="plot" onMouseLeave={() => H(null)} onMouseMove={e => { const r = e.currentTarget.getBoundingClientRect(); H(Math.min(vals.length - 1, Math.max(0, Math.round((e.clientX - r.left) / r.width * (vals.length - 1))))); }}><svg role="img" aria-label={measure + ' chart, ' + series.length + ' days'} viewBox={'0 0 ' + width + ' ' + height} preserveAspectRatio="none"><defs><linearGradient id="revenue-fill" x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stopColor="#a188ff" stopOpacity=".42"/><stop offset="100%" stopColor="#a188ff" stopOpacity=".015"/></linearGradient></defs>{[0, .25, .5, .75, 1].map(v => <path key={v} d={'M0 ' + (height * v) + 'H' + width} stroke="#32323f" strokeDasharray="3 5" vectorEffect="non-scaling-stroke"/>)}<path d={d + ' L' + width + ' ' + height + ' L0 ' + height + 'Z'} fill="url(#revenue-fill)"/><path d={d} fill="none" stroke="#b49aff" strokeWidth="2.7" vectorEffect="non-scaling-stroke"/>{hover !== null && pts[hover] && <circle cx={pts[hover][0]} cy={pts[hover][1]} r="4" fill="#e2d7ff"/>}</svg>{hover !== null && series[hover] && <div className="tooltip">{shortDate(series[hover].date)} · {measure === 'revenue' ? cash(vals[hover], currency) : vals[hover]}</div>}</div></div><div className="xaxis">{Array.from(new Set([0, .25, .5, .75, 1].map(f => Math.round(f * (series.length - 1))))).map(i => <span key={i}>{shortDate(series[i].date)}</span>)}</div></section>;
}
export function ProductGlyph({ category }: {
    category: string;
}) { const Icon = ({ Lighting: Lamp, Audio: AudioLines, Carry: Backpack, Workspace: Keyboard } as Record<string, typeof Package>)[category] || Package; return <span className={'productglyph cat' + (category?.length % 4 || 0)}><Icon size={19}/></span>; }
export function Dashboard({ o, s, go }: {
    o: Row;
    s: Row;
    go: (v: string) => void;
}) {
    const currency = s.currency, stats = o.current as number[], prev = o.prev as number[];
    const risk = o.atRisk as Row[], top = o.top as Row[];
    return <><div className="kpis">{stats.map((v, i) => { const Icon = icons[i], diff = prev[i] ? (v - prev[i]) / prev[i] * 100 : null; return <article key={i} className={'panel kpi ' + colors[i]}><div className="klabel"><span className="metricIcon"><Icon size={16}/></span>{metrics[i]}</div><div className="kvalue">{[0, 3].includes(i) ? cash(v, currency) : v.toLocaleString()}</div><div className="kfoot"><span className={'change ' + (diff !== null && diff < 0 ? 'negative' : '')}>{diff === null ? '—' : <>{diff < 0 ? <ArrowDownRight size={12}/> : <ArrowUpRight size={12}/>} {Math.abs(diff).toFixed(1)}%</>}</span><span>vs prior period</span></div></article>; })}</div>
 <div className="dashgrid"><Revenue series={o.series} currency={currency}/><section className="panel insights"><div className="panelhead"><div className="headingicon"><span className="intelicon"><Sparkles size={17}/></span><h2>Store intelligence</h2></div><span className="live"><i />Live</span></div>
 <div className="insightlist"><button onClick={() => go('inventory')}><span className="signal amber"><TriangleAlert size={15}/></span><div><b>{risk.length ? risk.length + ' products need stock' : 'Inventory is healthy'}</b><p>{risk.length ? risk[0].name + ' has ' + risk[0].available + ' units available.' : 'No active products are below their stock thresholds.'}</p></div><ChevronRight size={14}/></button>
 <button onClick={() => go('analytics')}><span className="signal violet"><ChartNoAxesCombined size={15}/></span><div><b>{top.length ? 'Top revenue driver' : 'Product performance'}</b><p>{top.length ? top[0].name + ' led with ' + cash(top[0].sales, currency) + ' in sales.' : 'Paid order lines will appear here.'}</p></div><ChevronRight size={14}/></button>
 <button onClick={() => go('orders')}><span className="signal teal"><Activity size={15}/></span><div><b>Payment review</b><p>{o.pending} orders are awaiting verified payment.</p></div><ChevronRight size={14}/></button></div><button className="insightlink" onClick={() => go('ai-assistant')}><Sparkles size={14}/> Ask store assistant <ArrowRight size={14}/></button></section></div>
 <div className="dashgrid bottom"><section className="panel"><div className="panelhead"><div><h2>Recent orders</h2><p>Latest activity in the selected period</p></div><button className="textbutton" onClick={() => go('orders')}>View orders <ArrowRight size={14}/></button></div><Table data={o.recent.slice(0, 5)} cols={[['Order', r => <strong>#{r.order_id}</strong>], ['Customer', r => r.customer], ['Status', r => <Badge value={r.payment_status}/>], ['Total', r => cash(r.total, currency)]]}/></section>
 <section className="panel"><div className="panelhead"><div><h2>Top products</h2><p>Ranked by paid sales</p></div><Box size={17} className="subtle"/></div>{top.length ? top.slice(0, 4).map((p, i) => <div key={p.sku} className="topproduct"><ProductGlyph category={p.category}/><div><b>{p.name}</b><small>{p.units} units sold</small></div><strong>{cash(p.sales, currency)}</strong></div>) : <Empty>No sales yet</Empty>}</section></div></>;
}
