import { createHash, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { addStore, check, email, id, one, rows, run, str, tx, type Row } from './db.ts';
export const digest = (s: string) => createHash('sha256').update(s).digest('hex');
function hash(pass: string, salt: string) { return scryptSync(pass, salt, 64).toString('hex'); }
export function register(b: Row, demo = false) {
    const uid = id(), org = id(), salt = randomBytes(16).toString('hex'), mail = demo ? uid + '@demo.invalid' : email(b.email);
    const name = demo ? 'Alex Morgan' : str(b.name, 'name', 80);
    const pass = demo ? randomBytes(32).toString('hex') : b.password;
    check(typeof pass === 'string' && pass.length >= 12 && pass.length <= 256, 'Use a password of 12–256 characters');
    const orgName = demo ? 'Forma Studio' : str(b.organization, 'organization', 90);
    const encoded = salt + '.' + hash(pass, salt);
    return tx(() => {
        check(!one('SELECT id FROM users WHERE email=?', mail), 'An account already uses that email', 409);
        run('INSERT INTO users(id,email,name,hash) VALUES(?,?,?,?)', uid, mail, name, encoded);
        run('INSERT INTO organizations VALUES(?,?,?)', org, orgName, +demo);
        run('INSERT INTO organization_members VALUES(?,?,?)', org, uid, 'Owner');
        const store = addStore(org, { name: demo ? 'Forma Supply' : b.store || orgName, currency: b.currency || 'USD' });
        return { uid, org, store };
    });
}
const dummy = '0'.repeat(32) + '.' + '0'.repeat(128);
export function login(b: Row) {
    const u = one('SELECT * FROM users WHERE email=?', email(b.email));
    const [salt, expected] = (u?.hash || dummy).split('.');
    check(typeof b.password === 'string' && b.password.length <= 256, 'Invalid email or password', 401);
    const valid = timingSafeEqual(Buffer.from(hash(b.password, salt), 'hex'), Buffer.from(expected, 'hex'));
    check(valid && u, 'Invalid email or password', 401);
    return { uid: u.id, org: one('SELECT org_id FROM organization_members WHERE user_id=? LIMIT 1', u.id)!.org_id };
}
export function makeSession(uid: string, org: string) { const token = randomBytes(32).toString('hex'); run('DELETE FROM sessions WHERE expires<?', Date.now()); run('INSERT INTO sessions VALUES(?,?,?,?)', digest(token), uid, org, Date.now() + 7 * 86400000); return token; }
export function session(token: string) { return one('SELECT u.id,u.email,u.name,u.verified_at,s.org_id,o.name organization,o.demo,m.role FROM sessions s JOIN users u ON u.id=s.user_id JOIN organizations o ON o.id=s.org_id JOIN organization_members m ON m.org_id=o.id AND m.user_id=u.id WHERE s.token=? AND s.expires>?', digest(token), Date.now()); }
export function storeFor(user: Row, s: string) { const store = one('SELECT * FROM stores WHERE org_id=? AND store_id=?', user.org_id, s); check(store, 'Store not found', 404); return store; }
export function permission(user: Row, roles: string[]) { check(roles.includes(user.role), 'Your role cannot perform this action', 403); }
export function workspace(user: Row) { return { user, stores: rows('SELECT store_id,store_name,currency,timezone,platform FROM stores WHERE org_id=? ORDER BY rowid', user.org_id), organizations: rows('SELECT o.id,o.name,m.role FROM organization_members m JOIN organizations o ON m.org_id=o.id WHERE m.user_id=? ORDER BY o.name', user.id) }; }
