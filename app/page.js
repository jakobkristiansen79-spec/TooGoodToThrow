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
  const [tab, setTab] = useState('stock');
  const [wines, setWines] = useState([]);
  const [toast, setToast] = useState('');
  const reload = useCallback(async () => setWines((await api('/api/wines')).wines), []);

  useEffect(() => { api('/api/auth/me').then(async (j) => { if (!j.user) location.href = '/login'; else { setMe(j.user); reload(); } }); }, [reload]);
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
      {tab === 'add' && <Add reload={reload} say={say} done={() => setTab('stock')} />}
      {tab === 'sales' && <Sales />}
      {tab === 'settings' && owner && <Settings say={say} reload={reload} />}
    </main>
    <nav>
      {[['stock', 'Stock'], ['add', 'Scan / add'], ['sales', 'Sales'], ...(owner ? [['settings', 'Settings']] : [])].map(([k, l]) =>
        <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}</button>)}
    </nav>
  </>);
}

function Stock({ wines, reload, say }) {
  const [open, setOpen] = useState(null);
  const [filter, setFilter] = useState('');
  const list = wines.filter((w) => w.name.toLowerCase().includes(filter.toLowerCase()));
  return (<>
    <input placeholder="Search stock" value={filter} onChange={(e) => setFilter(e.target.value)} />
    {!list.length && <p className="mute">No wines yet. Use “Scan / add”.</p>}
    {list.map((w) => <div key={w.id} className="card">
      <div className="row sp" onClick={() => setOpen(open === w.id ? null : w.id)} style={{ cursor: 'pointer' }}>
        <div><b>{w.name}</b> {w.vintage && <span className="mute">{w.vintage}</span>}
          <div className="mute">{w.quantity} in stock · {w.calc ? `sell ${kr(w.calc.price)}` : 'no price yet'}</div></div>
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

function Add({ reload, say, done }) {
  const [scanning, setScanning] = useState(false);
  const [f, setF] = useState({ barcode: '', name: '', vintage: '', reference_price: '', reference_source: '', quantity: 1 });
  const [hits, setHits] = useState([]);
  const [existing, setExisting] = useState(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const scanner = useRef(null);
  const set = (k, v) => setF((x) => ({ ...x, [k]: v }));

  async function lookup(barcode, q) {
    setBusy(true); setErr('');
    try {
      if (barcode) {
        const ex = (await api(`/api/wines?barcode=${encodeURIComponent(barcode)}`)).wines[0];
        if (ex) { setExisting(ex); setF((x) => ({ ...x, barcode, name: ex.name })); return; }
      }
      const r = await api(`/api/lookup?${barcode ? `barcode=${encodeURIComponent(barcode)}` : `q=${encodeURIComponent(q)}`}`);
      setHits(r.hits || []);
      setF((x) => ({ ...x, barcode: barcode || x.barcode, name: r.name || x.name,
        reference_price: r.reference?.price ?? x.reference_price, reference_source: r.reference ? `${r.reference.shop}${r.reference.onSale ? ' (sale price!)' : ''}` : x.reference_source }));
      if (!r.reference) setErr(r.note || 'No shop price found - type one in yourself.');
    } catch (e) { setErr(e.message); } finally { setBusy(false); }
  }

  async function startScan() {
    setErr(''); setScanning(true);
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error('This browser blocks the camera (needs https and a modern browser).');
      // wait until the #reader element has actually been rendered
      for (let i = 0; i < 20 && !document.getElementById('reader'); i++) await new Promise((r) => setTimeout(r, 50));
      const { Html5Qrcode, Html5QrcodeSupportedFormats: F } = await import('html5-qrcode');
      const s = new Html5Qrcode('reader', { formatsToSupport: [F.EAN_13, F.EAN_8, F.UPC_A, F.UPC_E, F.CODE_128, F.CODE_39, F.QR_CODE], useBarCodeDetectorIfSupported: true, verbose: false });
      scanner.current = s;
      let handled = false;
      await s.start({ facingMode: 'environment' }, { fps: 12, qrbox: (w, h) => ({ width: Math.floor(w * 0.85), height: Math.floor(Math.min(h, w) * 0.45) }) }, async (code) => {
        if (handled) return; handled = true;
        await s.stop().catch(() => {}); setScanning(false); lookup(code);
      }, () => {});
    } catch (e) {
      setScanning(false);
      const m = String(e?.message || e);
      setErr(/denied|permission|NotAllowed/i.test(m) ? 'Camera access was blocked - allow the camera for this site in the browser settings, or type the barcode below.' : `Scanner problem: ${m}. You can type the barcode or name below instead.`);
    }
  }
  async function scanFromPhoto(file) {
    const { Html5Qrcode } = await import('html5-qrcode');
    const holder = document.createElement('div'); holder.id = 'tmp-reader'; holder.style.display = 'none'; document.body.appendChild(holder);
    try { const s = new Html5Qrcode('tmp-reader', { verbose: false }); const code = await s.scanFile(file, false); s.clear(); return code; }
    catch { return null; } finally { holder.remove(); }
  }
  useEffect(() => () => { scanner.current?.isScanning && scanner.current.stop().catch(() => {}); }, []);

  async function onPhoto(e) {
    const file = e.target.files?.[0]; e.target.value = ''; if (!file) return;
    setBusy(true); setErr('');
    try {
      // 1) a clear barcode in the photo is the most reliable route
      const code = await scanFromPhoto(file);
      if (code) { await lookup(code); return; }
      // 2) otherwise read the label with AI
      const image = await new Promise((res) => { const fr = new FileReader(); fr.onload = () => res(fr.result); fr.readAsDataURL(file); });
      const small = await shrink(image);
      const r = await api('/api/lookup/label', { method: 'POST', body: { image: small } });
      setF((x) => ({ ...x, name: r.name || '', vintage: r.vintage && r.vintage !== 'null' ? r.vintage : '' }));
      await lookup(null, r.name);
    } catch (e2) {
      setErr(/ANTHROPIC_API_KEY/.test(e2.message) ? 'No barcode found in the photo, and label reading is not switched on yet. Type the wine name below, or photograph the barcode on the back.' : e2.message);
      setBusy(false);
    }
  }

  async function save() {
    setErr('');
    try {
      await api('/api/wines', { method: 'POST', body: { ...f } });
      say(`Added ${f.quantity} × ${f.name}`); await reload(); done();
    } catch (e) { setErr(e.message); }
  }

  return (<>
    <h2>Add wine to stock</h2>
    {scanning ? <><div id="reader" /><button className="ghost" style={{ width: '100%', marginTop: 8 }} onClick={() => { scanner.current?.stop().catch(() => {}); setScanning(false); }}>Cancel</button></> :
      <div className="row"><button onClick={startScan}>Scan barcode</button>
        <label style={{ flex: 1 }}><input type="file" accept="image/*" capture="environment" onChange={onPhoto} style={{ display: 'none' }} />
          <span className="ghost" style={{ display: 'block', textAlign: 'center', padding: 12, border: '1px solid var(--line)', borderRadius: 10, fontWeight: 600 }}>Photo of label</span></label></div>}
    {busy && <p className="mute">Looking up prices…</p>}
    {existing && <div className="card"><b>{existing.name}</b> is already in stock ({existing.quantity}). Adding will increase the count.</div>}
    <div className="card" style={{ marginTop: 10 }}>
      <label className="mute">Barcode (type it if scanning fails)</label>
      <div className="row"><input inputMode="numeric" value={f.barcode} onChange={(e) => set('barcode', e.target.value.replace(/\D/g, ''))} placeholder="e.g. 3760..." />
        <button className="ghost" style={{ flex: '0 0 auto' }} disabled={f.barcode.length < 8} onClick={() => lookup(f.barcode)}>Look up</button></div>
      <label className="mute">Name</label><input value={f.name} onChange={(e) => set('name', e.target.value)} onBlur={() => f.name && !f.reference_price && lookup(null, f.name)} />
      <div className="row"><div><label className="mute">Vintage</label><input value={f.vintage} onChange={(e) => set('vintage', e.target.value)} /></div>
        <div><label className="mute">Bottles</label><input type="number" min="1" value={f.quantity} onChange={(e) => set('quantity', e.target.value)} /></div></div>
      <label className="mute">Shop price per bottle, kr {f.reference_source && <span className="tag">{f.reference_source}</span>}</label>
      <input type="number" value={f.reference_price} onChange={(e) => { set('reference_price', e.target.value); set('reference_source', 'manual'); }} />
      {hits.length > 0 && <p className="mute">Other matches: {hits.slice(0, 4).map((h, i) => <button key={i} className="ghost" style={{ margin: 2, padding: '4px 8px', fontSize: '.8rem' }} onClick={() => setF((x) => ({ ...x, reference_price: h.price, reference_source: h.shop }))}>{h.shop} {kr(h.price)}</button>)}</p>}
      {err && <p className="err">{err}</p>}
      <button style={{ width: '100%', marginTop: 8 }} disabled={!f.name} onClick={save}>{existing ? 'Add to existing stock' : 'Save to stock'}</button>
    </div>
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
