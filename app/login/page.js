'use client';
import { useState } from 'react';
export default function Login() {
  const [pw, setPw] = useState(''); const [err, setErr] = useState('');
  async function go(e) {
    e.preventDefault();
    const r = await fetch('/api/auth/login', { method: 'POST', body: JSON.stringify({ password: pw }) });
    if (r.ok) location.href = '/'; else setErr(r.status === 401 ? 'Wrong password' : 'Server problem - the database may not be connected yet.');
  }
  return (<main><h1>Wine Cellar</h1><form onSubmit={go} className="card">
    <label className="mute">Owner password</label>
    <input type="password" value={pw} onChange={(e) => setPw(e.target.value)} autoFocus />
    <button style={{ width: '100%', marginTop: 8 }}>Log in</button>{err && <p className="err">{err}</p>}
  </form><p className="mute">Invited? Open the link you were sent instead.</p></main>);
}
