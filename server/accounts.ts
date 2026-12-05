import { randomBytes, scryptSync } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { spawn } from 'node:child_process';
import { check, dataDir, email, now, one, run, tx, HttpError } from './db.ts';
import { digest } from './auth.ts';
export function issueToken(user: string, kind: 'verify' | 'reset') {
    const token = randomBytes(32).toString('hex');
    tx(() => { run('DELETE FROM account_tokens WHERE (user_id=? AND kind=?) OR expires<?', user, kind, Date.now()); run('INSERT INTO account_tokens VALUES(?,?,?,?)', digest(token), user, kind, Date.now() + (kind === 'verify' ? 86400000 : 1800000)); });
    return token;
}
export function consume(token: unknown, kind: 'verify' | 'reset', password?: unknown) {
    check(typeof token === 'string' && /^[a-f0-9]{64}$/.test(token), 'Invalid or expired link');
    const salt = randomBytes(16).toString('hex');
    if (kind === 'reset')
        check(typeof password === 'string' && password.length >= 12 && password.length <= 256, 'Use 12–256 characters');
    const hash = kind === 'reset' ? salt + '.' + scryptSync(password as string, salt, 64).toString('hex') : null;
    return tx(() => { const row = one('SELECT user_id FROM account_tokens WHERE token_hash=? AND kind=? AND expires>?', digest(token), kind, Date.now()); check(row, 'Invalid or expired link'); run('DELETE FROM account_tokens WHERE user_id=? AND kind=?', row.user_id, kind); if (kind === 'verify')
        run('UPDATE users SET verified_at=? WHERE id=?', now(), row.user_id);
    else {
        run('UPDATE users SET hash=? WHERE id=?', hash, row.user_id);
        run('DELETE FROM sessions WHERE user_id=?', row.user_id);
    } });
}
export function mailEnabled() { return !!process.env.SMTP_HOST || process.env.LOCAL_MAIL_PREVIEW === 'true'; }
export async function sendAccountLink(address: string, kind: 'verify' | 'reset') {
    const mail = email(address), user = one('SELECT id,verified_at FROM users WHERE email=?', mail);
    if (!user || (kind === 'verify' && user.verified_at))
        return;
    const origin = process.env.PUBLIC_ORIGIN || 'http://127.0.0.1:' + (process.env.PORT || 4173), token = issueToken(user.id, kind);
    const link = origin + '/' + (kind === 'verify' ? 'verify-email' : 'reset-password') + '#' + token;
    const subject = kind === 'verify' ? 'Verify your Relay account' : 'Reset your Relay password';
    const message = subject + ' using this single-use link.\n\n' + link + '\n\nThe link expires in ' + (kind === 'verify' ? '24 hours.' : '30 minutes.');
    await sendMail(mail,subject,message);
}
export async function sendMail(mail:string,subject:string,message:string){
    if (process.env.SMTP_HOST) {
        await new Promise<void>((ok, fail) => { const child = spawn(process.env.PYTHON_BIN || 'python', ['scripts/send_account_mail.py'], { stdio: ['pipe', 'ignore', 'ignore'], windowsHide: true, timeout: 20000 }); child.on('error', () => fail(new HttpError(503, 'Email delivery unavailable'))); child.on('close', code => code === 0 ? ok() : fail(new HttpError(503, 'Email delivery unavailable'))); child.stdin.on('error', () => { }); child.stdin.end(JSON.stringify({ to: mail, subject, message })); });
        return;
    }
    check(process.env.LOCAL_MAIL_PREVIEW === 'true', 'Configure SMTP or enable local mail preview', 503);
    const folder = join(dataDir, 'mail-preview');
    mkdirSync(folder, { recursive: true });
    writeFileSync(join(folder, Date.now() + '-' + randomBytes(4).toString('hex') + '.txt'), 'To: ' + mail + '\nSubject: ' + subject + '\n\n' + message, { mode: 0o600 });
}
