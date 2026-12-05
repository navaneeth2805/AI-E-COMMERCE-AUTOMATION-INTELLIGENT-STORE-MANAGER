import React, { useEffect, useRef, useState } from 'react';
import { X, Inbox, ChevronLeft, ChevronRight, Search } from 'lucide-react';
export type Row = Record<string, any>;
export async function api(path: string, method = 'GET', b?: unknown) { const res = await fetch('/api/' + path, { method, headers: { 'Content-Type': 'application/json', 'X-Relay-Request': '1' }, body: b === undefined ? undefined : JSON.stringify(b) }); const v = await res.json(); if (!res.ok)
    throw new Error(v.error || 'Request failed'); return v; }
export const cash = (n: number, c: string) => new Intl.NumberFormat('en-US', { style: 'currency', currency: c, maximumFractionDigits: Number.isInteger(n) ? 0 : 2 }).format(n);
export const shortDate = (s: string) => new Date(s.slice(0, 10) + 'T12:00:00Z').toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
export function Badge({ value }: {
    value: string;
}) { let tone = /paid|fulfilled|completed|in stock|verified|^read$/i.test(value) ? 'green' : /pending|low|processing|open/i.test(value) ? 'amber' : /out of stock|critical|failed/i.test(value) ? 'red' : 'violet'; if (value === 'Unfulfilled')
    tone = 'muted'; return <span className={'badge ' + tone}><i />{value === 'PAID' ? 'Paid' : value === 'PENDING' ? 'Pending' : value}</span>; }
export function Empty({ children }: {
    children: React.ReactNode;
}) { return <div className="empty"><Inbox size={25}/><span>{children}</span></div>; }
export function Modal({ title, close, children }: {
    title: string;
    close: () => void;
    children: React.ReactNode;
}) { const ref = useRef<HTMLDialogElement>(null); useEffect(() => { ref.current?.showModal(); }, []); return <dialog ref={ref} onCancel={close} onClick={e => { if (e.target === ref.current)
    close(); }}><div className="modalhead"><h2>{title}</h2><button className="icon" aria-label="Close" onClick={close}><X size={18}/></button></div>{children}</dialog>; }
export interface Field {
    key: string;
    label: string;
    type?: string;
    options?: [
        string,
        string
    ][];
    value?: string | number;
    required?: boolean;
    min?: number;
    step?: string;
}
export function Form({ fields, action, submit = 'Save', close }: {
    fields: Field[];
    action: (v: Row) => Promise<unknown>;
    submit?: string;
    close: () => void;
}) {
    const [error, E] = useState(''), [busy, B] = useState(false);
    return <form className="form" onSubmit={async (e) => { e.preventDefault(); const v = Object.fromEntries(new FormData(e.currentTarget)); B(true); E(''); try {
        await action(v);
        close();
    }
    catch (e) {
        E((e as Error).message);
    }
    finally {
        B(false);
    } }}>{fields.map(f => <label key={f.key}>{f.label}{f.options ? <select name={f.key} defaultValue={f.value}>{f.options.map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select> : <input name={f.key} type={f.type || 'text'} defaultValue={f.value} required={f.required !== false} min={f.min} step={f.step} autoComplete={f.type === 'password' ? 'off' : undefined}/>}</label>)}{error && <p role="alert" className="error">{error}</p>}<div className="actions"><button type="button" onClick={close}>Cancel</button><button className="primary" disabled={busy}>{busy ? 'Saving…' : submit}</button></div></form>;
}
export function CsvDownload(name: string, keys: string[], rows: Row[]) { const quote = (x: unknown) => { const raw = String(x ?? ''); return '"' + (/^[=+@\-\t\r]/.test(raw) ? "'" : '') + raw.replaceAll('"', '""') + '"'; }; const text = [keys, ...rows.map(r => keys.map(k => r[k]))].map(a => a.map(quote).join(',')).join('\r\n'); const a = document.createElement('a'), u = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' })); a.href = u; a.download = name + '.csv'; a.click(); setTimeout(() => URL.revokeObjectURL(u), 5000); }
export function parseCsv(s: string) { const values: string[][] = []; let row: string[] = [], field = '', quoted = false; for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === '"') {
        if (quoted && s[i + 1] === '"') {
            field += '"';
            i++;
        }
        else
            quoted = !quoted;
    }
    else if (c === ',' && !quoted) {
        row.push(field);
        field = '';
    }
    else if (c === '\n' && !quoted) {
        row.push(field.replace(/\r$/, ''));
        values.push(row);
        row = [];
        field = '';
    }
    else
        field += c;
} if (quoted)
    throw new Error('Unclosed quote in CSV'); if (field || row.length) {
    row.push(field.replace(/\r$/, ''));
    values.push(row);
} const headers = values.shift()?.map(x => x.replace(/^\uFEFF/, '').trim()) || []; if (!['sku', 'name', 'price'].every(k => headers.includes(k)))
    throw new Error('CSV needs sku, name and price columns'); return values.filter(v => v.some(Boolean)).map(v => Object.fromEntries(headers.map((k, i) => [k, v[i]]))); }
export function Table({ cols, data, empty = 'No records yet', onRow }: {
    cols: [
        string,
        (v: Row) => React.ReactNode
    ][];
    data: Row[];
    empty?: string;
    onRow?: (v: Row) => void;
}) { if (!data.length)
    return <Empty>{empty}</Empty>; return <div className="tablewrap"><table><thead><tr>{cols.map(([k]) => <th key={k}>{k}</th>)}</tr></thead><tbody>{data.map((r, i) => <tr key={i} onClick={() => onRow?.(r)} className={onRow ? 'click' : ''}>{cols.map(([k, fn], j) => <td key={k}>{onRow && j === 0 ? <button className="rowlink" onClick={e => { e.stopPropagation(); onRow(r); }}>{fn(r)}</button> : fn(r)}</td>)}</tr>)}</tbody></table></div>; }
export function GridTable({ cols, data, filters = [], onRow, placeholder = 'Search records…' }: {
    cols: [
        string,
        (v: Row) => React.ReactNode
    ][];
    data: Row[];
    filters?: [
        string,
        string[]
    ][];
    onRow?: (v: Row) => void;
    placeholder?: string;
}) {
    const [q, Q] = useState(''), [filter, F] = useState<Record<string, string>>({}), [page, P] = useState(0);
    const filtered = data.filter(r => Object.values(r).some(v => String(v ?? '').toLowerCase().includes(q.toLowerCase())) && Object.entries(filter).every(([k, v]) => !v || r[k] === v));
    const p = Math.min(page, Math.max(0, Math.ceil(filtered.length / 12) - 1));
    return <section className="panel"><div className="toolbar"><label className="search"><Search size={15}/><input placeholder={placeholder} aria-label={placeholder} value={q} onChange={e => { Q(e.target.value); P(0); }}/></label>{filters.map(([k, opts]) => <select aria-label={'Filter ' + k} key={k} value={filter[k] || ''} onChange={e => { F({ ...filter, [k]: e.target.value }); P(0); }}><option value="">All {k.replaceAll('_', ' ')}</option>{opts.map(v => <option key={v}>{v}</option>)}</select>)}</div><Table cols={cols} data={filtered.slice(p * 12, p * 12 + 12)} onRow={onRow} empty="No matching records"/><footer className="paging"><span>{filtered.length} records</span><span><button className="icon" disabled={!p} aria-label="Previous page" onClick={() => P(p - 1)}><ChevronLeft size={15}/></button> {p + 1} / {Math.max(1, Math.ceil(filtered.length / 12))} <button className="icon" disabled={(p + 1) * 12 >= filtered.length} aria-label="Next page" onClick={() => P(p + 1)}><ChevronRight size={15}/></button></span></footer></section>;
}
