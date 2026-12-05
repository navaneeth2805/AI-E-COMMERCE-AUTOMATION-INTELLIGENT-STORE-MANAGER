import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, readFileSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
process.env.DATA_DIR = mkdtempSync(join(tmpdir(), 'relay-account-'));
process.env.LOCAL_MAIL_PREVIEW = 'true';
const { register, makeSession, session, login } = await import('../server/auth.ts');
const { sendAccountLink, consume } = await import('../server/accounts.ts');
const { db, one } = await import('../server/db.ts');
after(() => { db.close(); rmSync(process.env.DATA_DIR!, { recursive: true, force: true }); });
test('verification and password reset links are single use; reset revokes existing sessions', async () => {
    const b = { name: 'Account', organization: 'Org', email: 'account@example.test', password: 'before-password-1' }, a = register(b), t = makeSession(a.uid, a.org);
    for (const kind of ['verify', 'reset'] as const) {
        await sendAccountLink(b.email, kind);
        const dir = join(process.env.DATA_DIR!, 'mail-preview');
        const body = readdirSync(dir).map(x => readFileSync(join(dir, x), 'utf8')).find(x => x.includes(kind === 'verify' ? '/verify-email#' : '/reset-password#'))!;
        const token = body.match(/#([a-f0-9]{64})/)![1];
        consume(token, kind, 'after-password-2');
        assert.throws(() => consume(token, kind, 'after-password-2'));
    }
    assert.ok(one('SELECT verified_at FROM users WHERE id=?', a.uid)!.verified_at);
    assert.equal(session(t), undefined);
    assert.throws(() => login(b));
    assert.equal(login({ ...b, password: 'after-password-2' }).uid, a.uid);
});
