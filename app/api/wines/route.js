import { q } from '@/lib/db';
import { requireUser } from '@/lib/auth';
import { loadSettings } from '@/lib/settings';
import { priceFor } from '@/lib/pricing';

function withPrice(w, s) { return { ...w, calc: priceFor(w, s) }; }

export async function GET(req) {
  const { error } = await requireUser(); if (error) return error;
  const barcode = new URL(req.url).searchParams.get('barcode');
  const s = await loadSettings();
  const rows = barcode
    ? await q('SELECT * FROM wines WHERE barcode=$1 ORDER BY id DESC', [barcode])
    : await q('SELECT * FROM wines ORDER BY name');
  return Response.json({ wines: rows.map((w) => withPrice(w, s)) });
}

// Create a wine, or add quantity to an existing one with the same barcode.
export async function POST(req) {
  const { error } = await requireUser(); if (error) return error;
  const b = await req.json();
  const qty = Math.max(parseInt(b.quantity) || 0, 0);
  const s = await loadSettings();
  if (b.barcode) {
    const ex = (await q('SELECT * FROM wines WHERE barcode=$1 LIMIT 1', [b.barcode]))[0];
    if (ex) {
      const r = (await q('UPDATE wines SET quantity=quantity+$1 WHERE id=$2 RETURNING *', [qty, ex.id]))[0];
      return Response.json({ wine: withPrice(r, s), merged: true });
    }
  }
  if (!b.name || !String(b.name).trim()) return Response.json({ error: 'name required' }, { status: 400 });
  const r = (await q(
    `INSERT INTO wines(barcode, name, vintage, reference_price, reference_source, claim_price, quantity)
     VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
    [b.barcode || null, String(b.name).trim(), b.vintage || null,
     b.reference_price === '' || b.reference_price == null ? null : Number(b.reference_price),
     b.reference_source || (b.reference_price ? 'manual' : null),
     b.claim_price === '' || b.claim_price == null ? null : Number(b.claim_price), qty]))[0];
  return Response.json({ wine: withPrice(r, s) });
}
