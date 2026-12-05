import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { mkdirSync, readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
export const dataDir = resolve(process.env.DATA_DIR || 'data');
mkdirSync(dataDir, { recursive: true });
export const db = new DatabaseSync(resolve(dataDir, 'relay.sqlite'));
db.exec('PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000; CREATE TABLE IF NOT EXISTS migrations(name TEXT PRIMARY KEY)');
export type Row = Record<string, any>;
export const rows = (sql: string, ...args: SQLInputValue[]): Row[] => db.prepare(sql).all(...args);
export const one = (sql: string, ...args: SQLInputValue[]): Row | undefined => db.prepare(sql).get(...args);
export const run = (sql: string, ...args: SQLInputValue[]) => db.prepare(sql).run(...args);
export function tx<T>(work: () => T): T { db.exec('BEGIN IMMEDIATE'); try {
    const result = work();
    db.exec('COMMIT');
    return result;
}
catch (error) {
    db.exec('ROLLBACK');
    throw error;
} }
for (const name of readdirSync('db').filter(n => n.endsWith('.sql')).sort()) {
    if (!one('SELECT name FROM migrations WHERE name=?', name))
        tx(() => { db.exec(readFileSync(resolve('db', name), 'utf8')); run('INSERT INTO migrations VALUES(?)', name); });
}
export const id = randomUUID;
export const now = () => new Date().toISOString();
export class HttpError extends Error {
    status: number;
    constructor(status: number, message: string) { super(message); this.status = status; }
}
export function check(ok: unknown, message: string, status = 400): asserts ok { if (!ok)
    throw new HttpError(status, message); }
export function str(value: unknown, label: string, max = 160) { check(typeof value === 'string' && value.trim().length > 0 && value.trim().length <= max, 'Enter a valid ' + label); return value.trim(); }
export function num(value: unknown, label: string, integer = false) { check(value !== null && value !== '' && typeof value !== 'boolean' && Number.isFinite(Number(value)) && Number(value) >= 0 && Number(value) <= 1e9 && (!integer || Number.isInteger(Number(value))), 'Invalid ' + label); return Number(value); }
export function email(v: unknown) { const s = str(v, 'email', 254).toLowerCase(); check(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s), 'Enter a valid email'); return s; }
export function storeInfo(b: Row) { const name = str(b.name, 'store name', 80), currency = str(b.currency || 'USD', 'currency', 3).toUpperCase(), zone = str(b.timezone || 'UTC', 'timezone', 80); check(Intl.supportedValuesOf('currency').includes(currency), 'Choose a valid currency'); try {
    new Intl.DateTimeFormat('en', { timeZone: zone });
}
catch {
    throw new HttpError(400, 'Unknown timezone');
} return { name, currency, zone }; }
export function addStore(org: string, b: Row) { const s = id(), v = storeInfo(b); run('INSERT INTO stores(store_id,org_id,store_name,currency,timezone,platform) VALUES(?,?,?,?,?,?)', s, org, v.name, v.currency, v.zone, 'Local'); return s; }
