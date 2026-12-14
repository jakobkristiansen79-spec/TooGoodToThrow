'use client';
import { useEffect, useRef, useState, useCallback } from 'react';

const api = async (url, opts = {}) => {
  const r = await fetch(url, { ...opts, body: opts.body ? JSON.stringify(opts.body) : undefined });
  const j = await r.json().catch(() => ({}));
  if (r.status === 401) { location.href = '/login'; throw new Error('unauthorized'); }
  if (!r.ok) throw new Error(j.error || 'Something went wrong');
  return j;
};
const kr = (n) => (n == null ? '–' : `${Math.round(Number(n)).toLocaleString('da-DK')} kr`);

export default function App() {
  const [me, setMe] = useState(null);
  const [tab, setTab] = useState('add');
  const [wines, setWines] = useState([]);
  const [toast, setToast] = useState('');
  const reload = useCallback(async () => setWines((await api('/api/wines')).wines), []);

  useEffect(() => { api('/api/auth/me').then(async (j) => { if (!j.user) location.href = '/login'; else { setMe(j.user); reload(); } }); }, [reload]);
  useEffect(() => {
    if (!wines.some((w) => w.lookup_state === 'pending')) return;
    const t = setTimeout(reload, 4000); return () => clearTimeout(t);
  }, [wines, reload]);
  const say = (m) => { setToast(m); setTimeout(() => setToast(''), 3500); };
  if (!me) return <main className="mute">Loading…</main>;
  const owner = me.role === 'owner';

  return (<>
    <main>
      <div className="row sp" style={{ marginBottom: 8 }}>
        <h1 style={{ margin: 0 }}>Wine Cellar</h1>
        <button className="ghost" style={{ flex: 'none' }} onClick={async () => { await api('/api/auth/logout', { method: 'POST' }); location.href = '/login'; }}>Log out</button>
      </div>
      {toast && <div className="card ok">{toast}</div>}
      {tab === 'stock' && <Stock wines={wines} reload={reload} say={say} />}
      {tab === 'add' && <Add wines={wines} reload={reload} />}
      {tab === 'sales' && <Sales />}
      {tab === 'settings' && owner && <Settings say={say} reload={reload} />}
    </main>
    <nav>
      {[['stock', 'Stock'], ['add', 'Scan / add'], ['sales', 'Sales'], ...(owner ? [['settings', 'Settings']] : [])].map(([k, l]) =>
        <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}</button>)}
    </nav>
  </>);
}

const thumb = (w) => w.image_url || (w.has_label ? `/api/wines/${w.id}/label` : null);
const Thumb = ({ w }) => thumb(w) ? <img src={thumb(w)} alt="" style={{ width: 44, height: 56, objectFit: 'contain', borderRadius: 6, background: '#fff1', flex: 'none' }} /> : null;

function NeedsPrice({ w, reload, say }) {
  const [price, setPrice] = useState(''); const [name, setName] = useState(w.name_pending ? '' : w.name); const [qty, setQty] = useState(w.quantity); const [err, setErr] = useState('');
  const save = async () => { setErr(''); try { await api(`/api/wines/${w.id}`, { method: 'PATCH', body: { reference_price: price, quantity: qty, ...(name ? { name } : {}) } }); say('Saved'); await reload(); } catch (e) { setErr(e.message); } };
  return (<div className="card">
    <div className="row" style={{ alignItems: 'center' }}><Thumb w={w} />
      <div style={{ flex: 1 }}><b>{w.name_pending ? 'Unidentified bottle' : w.name}</b>{w.vintage && <span className="mute"> {w.vintage}</span>}
        <div className="mute">{w.lookup_note || 'No price found.'}{w.barcode ? ` · ${w.barcode}` : ''}</div></div></div>
    {w.name_pending && <><label className="mute">Name</label><input value={name} onChange={(e) => setName(e.target.value)} placeholder="Producer, wine, vintage" /></>}
    <div className="row"><div><label className="mute">Shop price per bottle, kr</label><input type="number" inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} /></div>
      <div><label className="mute">Bottles in stock</label><input type="number" min="0" value={qty} onChange={(e) => setQty(e.target.value)} /></div></div>
    <div className="row"><button className="ghost" onClick={async () => { await api(`/api/wines/${w.id}/fill`, { method: 'POST' }); await reload(); }}>Try lookup again</button>
      <button disabled={!price || (w.name_pending && !name)} onClick={save}>Save</button></div>
    {err && <p className="err">{err}</p>}
  </div>);
}

function Stock({ wines, reload, say }) {
  const [open, setOpen] = useState(null);
  const [filter, setFilter] = useState('');
  const needs = wines.filter((w) => w.lookup_state === 'needs_price');
  const list = wines.filter((w) => w.lookup_state !== 'needs_price' && w.name.toLowerCase().includes(filter.toLowerCase()));
  return (<>
    {needs.length > 0 && <><h2>Needs price ({needs.length})</h2>{needs.map((w) => <NeedsPrice key={w.id} w={w} reload={reload} say={say} />)}<h2>Stock</h2></>}
    <input placeholder="Search stock" value={filter} onChange={(e) => setFilter(e.target.value)} />
    {!list.length && !needs.length && <p className="mute">No wines yet. Use “Scan / add”.</p>}
    {list.map((w) => <div key={w.id} className="card">
      <div className="row sp" onClick={() => setOpen(open === w.id ? null : w.id)} style={{ cursor: 'pointer', alignItems: 'center' }}>
        <Thumb w={w} />
        <div style={{ flex: 1 }}><b>{w.name}</b> {w.vintage && <span className="mute">{w.vintage}</span>}
          <div className="mute">{w.quantity} in stock · {w.lookup_state === 'pending' ? 'looking up price…' : w.calc ? `sell ${kr(w.calc.price)}` : 'no price yet'}</div></div>
        <span className="big" style={{ flex: 'none' }}>{w.quantity}</span>
      </div>
      {open === w.id && <WineActions w={w} reload={reload} say={say} close={() => setOpen(null)} />}
    </div>)}
  </>);
}

function WineActions({ w, reload, say, close }) {
  const [qty, setQty] = useState(1);
  const [price, setPrice] = useState(w.calc?.price ?? '');
  const [claim, setClaim] = useState(w.claim_price ?? '');
  const [ref, setRef] = useState(w.reference_price ?? '');
  const [err, setErr] = useState('');
  const go = async (fn) => { setErr(''); try { await fn(); await reload(); } catch (e) { setErr(e.message); } };
  return (<div style={{ marginTop: 10 }}>
    {w.calc && <p className="mute">Cost {kr(w.calc.cost)} ({w.claim_price != null ? 'real claim' : 'estimated'}) + markup {kr(w.calc.markup)}</p>}
    <div className="row">
      <div><label className="mute">Bottles</label><input type="number" min="1" value={qty} onChange={(e) => setQty(e.target.value)} /></div>
      <div><label className="mute">Price per bottle</label><input type="number" value={price} onChange={(e) => setPrice(e.target.value)} /></div>
    </div>
    <button style={{ width: '100%' }} disabled={!w.calc} onClick={() => go(async () => { await api('/api/sales', { method: 'POST', body: { wine_id: w.id, qty, price } }); say(`Sold ${qty} × ${w.name}`); close(); })}>Sell</button>
    <h2>Adjust</h2>
    <div className="row">
      <div><label className="mute">Shop price (reference)</label><input type="number" value={ref} onChange={(e) => setRef(e.target.value)} /></div>
      <div><label className="mute">Real claim price</label><input type="number" value={claim} placeholder="optional" onChange={(e) => setClaim(e.target.value)} /></div>
    </div>
    <div className="row">
      <button className="ghost" onClick={() => go(async () => { await api(`/api/wines/${w.id}`, { method: 'PATCH', body: { reference_price: ref, claim_price: claim } }); say('Prices saved'); })}>Save prices</button>
      <button className="ghost" onClick={() => go(async () => { const n = prompt('Correct stock count', w.quantity); if (n != null) await api(`/api/wines/${w.id}`, { method: 'PATCH', body: { quantity: n } }); })}>Fix stock</button>
    </div>
    {err && <p className="err">{err}</p>}
  </div>);
}

function Add({ wines, reload }) {
  const [scanning, setScanning] = useState(false);
  const [lastId, setLastId] = useState(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [m, setM] = useState({ barcode: '', name: '' });
  const last = wines.find((w) => w.id === lastId);

  // Saves at once with 1 bottle; name, price and photo are filled in by the server in the background.
  async function capture(body) {
    setBusy(true); setErr('');
    try { const r = await api('/api/wines', { method: 'POST', body: { quantity: 1, ...body } }); setLastId(r.wine.id); await reload(); return true; }
    catch (e) { setErr(e.message); return false; } finally { setBusy(false); }
  }
  async function setQty(n) { if (n < 0 || !last) return; await api(`/api/wines/${last.id}`, { method: 'PATCH', body: { quantity: n } }); await reload(); }

  const videoRef = useRef(null);
  const stopCam = useRef(null);
  async function startScan() {
    setErr(''); setScanning(true);
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error('This browser blocks the camera (needs https and a modern browser).');
      for (let i = 0; i < 20 && !videoRef.current; i++) await new Promise((r) => setTimeout(r, 50));
      const { startCamera } = await import('@/lib/scan');
      stopCam.current = await startCamera(videoRef.current, (code) => { stopCam.current = null; setScanning(false); capture({ barcode: code }); });
    } catch (e) {
      setScanning(false);
      const msg = String(e?.message || e);
      setErr(/denied|permission|NotAllowed/i.test(msg) ? 'Camera access was blocked - allow the camera for this site in the browser settings, or type the barcode below.' : `Scanner problem: ${msg}. You can type the barcode or name below instead.`);
    }
  }
  function cancelScan() { stopCam.current?.(); stopCam.current = null; setScanning(false); }
  useEffect(() => () => { stopCam.current?.(); }, []);

  async function onPhoto(e) {
    const file = e.target.files?.[0]; e.target.value = ''; if (!file) return;
    setBusy(true); setErr('');
    try {
      const { decodeFile } = await import('@/lib/scan'); const code = await decodeFile(file).catch(() => null); // a clear barcode in the photo is most reliable
      if (code) { await capture({ barcode: code }); return; }
      const image = await new Promise((res) => { const fr = new FileReader(); fr.onload = () => res(fr.result); fr.readAsDataURL(file); });
      await capture({ label_image: await shrink(image, 1000) });  // label is read on the server, after saving
    } catch (e2) { setErr(e2.message); setBusy(false); }
  }

  const state = !last ? null : last.lookup_state === 'pending' ? 'Saved. Looking up the price in the background…'
    : last.lookup_state === 'needs_price' ? 'Saved, but no price found - it is on the “Needs price” list in Stock.'
    : last.calc ? `Saved. Sell price ${kr(last.calc.price)} (shop ${kr(last.reference_price)}, ${last.reference_source || 'manual'})` : 'Saved.';

  return (<>
    <h2>Add wine to stock</h2>
    {scanning ? <><div style={{ position: 'relative' }}><video ref={videoRef} style={{ width: '100%', borderRadius: 12, background: '#000' }} />
        <div style={{ position: 'absolute', left: '8%', right: '8%', top: '35%', bottom: '35%', border: '2px solid #fff8', borderRadius: 8, pointerEvents: 'none' }} /></div>
      <p className="mute">Hold the barcode flat in the frame, about 15-20 cm away. Tilt to avoid glare.</p>
      <button className="ghost" style={{ width: '100%', marginTop: 4 }} onClick={cancelScan}>Cancel</button></> :
      <div className="row"><button onClick={startScan} disabled={busy}>Scan barcode</button>
        <label style={{ flex: 1 }}><input type="file" accept="image/*" capture="environment" onChange={onPhoto} style={{ display: 'none' }} />
          <span className="ghost" style={{ display: 'block', textAlign: 'center', padding: 12, border: '1px solid var(--line)', borderRadius: 10, fontWeight: 600 }}>Photo of label</span></label></div>}
    {busy && <p className="mute">Saving…</p>}
    {err && <p className="err">{err}</p>}
    {last && <div className="card" style={{ marginTop: 10 }}>
      <div className="row" style={{ alignItems: 'center' }}><Thumb w={last} />
        <div style={{ flex: 1 }}><b>{last.name_pending ? 'Identifying the bottle…' : last.name}</b> {last.vintage && <span className="mute">{last.vintage}</span>}
          <div className={last.lookup_state === 'needs_price' ? 'err' : 'mute'}>{state}</div></div></div>
      <label className="mute">How many bottles of this wine are in the cellar?</label>
      <div className="row" style={{ alignItems: 'center' }}>
        <button className="ghost" style={{ flex: 'none', width: 56 }} onClick={() => setQty(last.quantity - 1)}>−</button>
        <input type="number" min="0" value={last.quantity} onChange={(e) => setQty(Number(e.target.value))} style={{ textAlign: 'center', fontSize: '1.4rem' }} />
        <button className="ghost" style={{ flex: 'none', width: 56 }} onClick={() => setQty(last.quantity + 1)}>+</button></div>
      <button style={{ width: '100%', marginTop: 8 }} onClick={startScan}>Scan next bottle</button>
    </div>}
    <details style={{ marginTop: 10 }}><summary className="mute">Type a barcode or name instead</summary>
      <div className="card">
        <label className="mute">Barcode</label><input inputMode="numeric" value={m.barcode} onChange={(e) => setM({ ...m, barcode: e.target.value.replace(/\D/g, '') })} placeholder="e.g. 3760..." />
        <label className="mute">Or wine name</label><input value={m.name} onChange={(e) => setM({ ...m, name: e.target.value })} placeholder="Producer, wine, vintage" />
        <button style={{ width: '100%', marginTop: 8 }} disabled={busy || (m.barcode.length < 8 && !m.name.trim())} onClick={async () => { if (await capture({ barcode: m.barcode, name: m.name })) setM({ barcode: '', name: '' }); }}>Save</button>
      </div></details>
  </>);
}

function shrink(dataUrl, max = 1280) {
  return new Promise((res) => {
    const img = new Image();
    img.onload = () => { const s = Math.min(1, max / Math.max(img.width, img.height)); const c = document.createElement('canvas'); c.width = img.width * s; c.height = img.height * s; c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); res(c.toDataURL('image/jpeg', 0.8)); };
    img.src = dataUrl;
  });
}

function Sales() {
  const [d, setD] = useState(null);
  useEffect(() => { api('/api/sales').then(setD); }, []);
  if (!d) return <p className="mute">Loading…</p>;
  const t = d.totals;
  return (<>
    <h2>Totals</h2>
    <div className="card"><div className="row"><div><div className="mute">Sold</div><div className="big">{kr(t.revenue)}</div></div>
      <div><div className="mute">Bottles</div><div className="big">{t.bottles}</div></div></div>
      <div className="row" style={{ marginTop: 8 }}><div><div className="mute">Cost (est.)</div><b>{kr(t.cost)}</b></div><div><div className="mute">Markup earned</div><b>{kr(t.markup)}</b></div></div></div>
    <h2>History</h2>
    {d.sales.map((s) => <div key={s.id} className="card"><div className="row sp"><div><b>{s.qty} × {s.wine_name}</b><div className="mute">{new Date(s.sold_at).toLocaleString('da-DK')} · {s.sold_by}</div></div><b style={{ flex: 'none' }}>{kr(s.qty * s.unit_price)}</b></div></div>)}
  </>);
}

function Settings({ say }) {
  const [s, setS] = useState(null); const [killed, setKilled] = useState(false);
  const [invites, setInvites] = useState([]); const [users, setUsers] = useState([]);
  const [inv, setInv] = useState({ name: '', hours: 24 }); const [link, setLink] = useState('');
  const load = useCallback(async () => {
    setS((await api('/api/settings')).settings); setKilled((await api('/api/killswitch')).killed);
    setInvites((await api('/api/invites')).invites); setUsers((await api('/api/users')).users);
  }, []);
  useEffect(() => { load(); }, [load]);
  if (!s) return <p className="mute">Loading…</p>;
  const tier = (i, k, v) => setS({ ...s, tiers: s.tiers.map((t, j) => (j === i ? { ...t, [k]: v } : t)) });
  return (<>
    <h2>Pricing</h2>
    <div className="card">
      <label className="mute">Estimated claim price = % of shop price</label>
      <input type="number" value={s.costPct} onChange={(e) => setS({ ...s, costPct: e.target.value })} />
      <p className="mute" style={{ marginBottom: 4 }}>Markup on top of cost, by cost tier:</p>
      {s.tiers.map((t, i) => <div className="row" key={i}>
        <div className="mute">{t.upTo == null ? 'Above' : 'Up to'}</div>
        <input type="number" disabled={t.upTo == null} value={t.upTo ?? ''} placeholder="kr" onChange={(e) => tier(i, 'upTo', e.target.value)} />
        <select value={t.type} onChange={(e) => tier(i, 'type', e.target.value)}><option value="percent">%</option><option value="fixed">kr/fl</option></select>
        <input type="number" value={t.value} onChange={(e) => tier(i, 'value', e.target.value)} />
      </div>)}
      <div className="row"><button className="ghost" onClick={() => setS({ ...s, tiers: [{ upTo: 150, type: 'percent', value: 10 }, ...s.tiers] })}>Add tier</button>
        <button onClick={async () => { await api('/api/settings', { method: 'PUT', body: s }); say('Pricing saved'); load(); }}>Save pricing</button></div>
    </div>

    <h2>Invite someone</h2>
    <div className="card">
      <div className="row"><input placeholder="Name" value={inv.name} onChange={(e) => setInv({ ...inv, name: e.target.value })} />
        <select value={inv.hours} onChange={(e) => setInv({ ...inv, hours: e.target.value })}><option value="1">Valid 1 hour</option><option value="24">Valid 24 hours</option><option value="72">Valid 3 days</option></select></div>
      <button style={{ width: '100%' }} disabled={!inv.name || killed} onClick={async () => { const r = await api('/api/invites', { method: 'POST', body: inv }); setLink(r.link); load(); }}>Create link</button>
      {killed && <p className="err">Kill switch is on - invitations are disabled.</p>}
      {link && <div style={{ marginTop: 8 }}><p className="mute">Shown once - send it now. Works once, then expires.</p><input readOnly value={link} onFocus={(e) => e.target.select()} />
        <button className="ghost" onClick={() => { navigator.clipboard?.writeText(link); say('Copied'); }}>Copy</button></div>}
      {invites.filter((i) => i.open).map((i) => <div className="row sp" key={i.id} style={{ marginTop: 8 }}><span>{i.name} <span className="mute">until {new Date(i.expires_at).toLocaleString('da-DK')}</span></span>
        <button className="ghost" style={{ flex: 'none' }} onClick={async () => { await api(`/api/invites?id=${i.id}`, { method: 'DELETE' }); load(); }}>Revoke</button></div>)}
    </div>

    <h2>People with access</h2>
    <div className="card">{users.filter((u) => !u.revoked).length === 0 && <span className="mute">Nobody yet.</span>}
      {users.filter((u) => !u.revoked).map((u) => <div className="row sp" key={u.id}><span>{u.name}</span>
        <button className="ghost" style={{ flex: 'none' }} onClick={async () => { await api(`/api/users?id=${u.id}`, { method: 'DELETE' }); load(); }}>Remove access</button></div>)}</div>

    <h2>Kill switch</h2>
    <div className="card"><p className="mute">Instantly cancels all open invitation links and logs everyone else out. While it is on, no invitation works.</p>
      <button className={killed ? '' : 'bad'} style={{ width: '100%' }} onClick={async () => { if (killed || confirm('Log out everyone and cancel all invitations?')) { await api('/api/killswitch', { method: 'POST', body: { on: !killed } }); load(); } }}>{killed ? 'Turn kill switch OFF' : 'Turn kill switch ON'}</button></div>
  </>);
}
