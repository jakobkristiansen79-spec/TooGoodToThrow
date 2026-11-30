'use client';
import { useState, use } from 'react';
export default function Invite({ params }) {
  const { token } = use(params);
  const [msg, setMsg] = useState('');
  async function accept() {
    const r = await fetch('/api/invite/accept', { method: 'POST', body: JSON.stringify({ token }) });
    if (r.ok) location.href = '/'; else setMsg((await r.json()).error || 'Invalid link');
  }
  // Accepting is an explicit tap, so link-preview bots in chat apps cannot burn the single-use link.
  return (<main><h1>Wine Cellar</h1><div className="card"><p>You have been invited to the wine cellar app.</p>
    <button style={{ width: '100%' }} onClick={accept}>Open the app</button>{msg && <p className="err">{msg}</p>}</div></main>);
}
