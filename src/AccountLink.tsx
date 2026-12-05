import React, { useState } from 'react';
import { api } from './common';
export default function AccountLink() {
    const path = location.pathname.slice(1), [token] = useState(() => { const v = location.hash.slice(1); history.replaceState({}, '', location.pathname); return v; }), [msg, M] = useState(''), [error, E] = useState(''), [busy, B] = useState(false);
    const forgot = path === 'forgot-password', reset = path === 'reset-password', title = forgot ? 'Recover your account' : reset ? 'Set a new password' : 'Verify your email';
    return <main className="splash"><div className="brand"><img src="/mark.svg" alt=""/>Relay.</div><section className="authcard"><h2>{title}</h2>{msg ? <p role="status">{msg}</p> : <form className="form" onSubmit={async (e) => { e.preventDefault(); B(true); E(''); try {
        const b = Object.fromEntries(new FormData(e.currentTarget));
        const v = await api('auth/' + path, 'POST', { ...b, token });
        M(v.message);
    }
    catch (e) {
        E((e as Error).message);
    }
    finally {
        B(false);
    } }}>{forgot ? <label>Account email<input type="email" name="email" required/></label> : reset ? <label>New password<input type="password" name="password" minLength={12} maxLength={256} required/></label> : <p>Confirm ownership of the address linked to your account.</p>}{error && <p role="alert" className="error">{error}</p>}<button className="primary" disabled={busy}>{busy ? 'Submitting…' : forgot ? 'Request reset link' : reset ? 'Update password' : 'Verify email'}</button></form>}<a className="authswitch" href="/login">Return to sign in</a></section></main>;
}
