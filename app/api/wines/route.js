import { after } from 'next/server';
import { q } from '@/lib/db';
import { requireUser } from '@/lib/auth';
import { loadSettings } from '@/lib/settings';
import { priceFor } from '@/lib/pricing';
import { COLS, slim } from '@/lib/wines';
import { fillWine } from '@/lib/fill';

export const maxDuration = 60;

function withPrice(w, s) { const x = slim(w); return { ...x, calc: priceFor(x, s) }; }

export async function GET(req) {
  const { error } = await requireUser(); if (error) return error;
  const barcode = new URL(req.url).searchParams.get('barcode');
  const s = await loadSettings();
  const rows = barcode
    ? await q(`SELECT ${COLS} FROM wines WHERE barcode=$1 ORDER BY id DESC`, [barcode])
    : await q(`SELECT ${COLS} FROM wines ORDER BY name`);
  return Response.json({ wines: rows.map((w) => withPrice(w, s)) });
}

// Capture: saves at once (barcode, name and/or label photo + quantity) and fills in name, price and photo in the background.
// A second scan of the same barcode adds to the existing wine.
export async function POST(req) {
  const { error } = await requireUser(); if (error) return error;
  const b = await req.json();
  const qty = Math.max(parseInt(b.quantity) || 0, 0);
  const s = await loadSettings();
  const barcode = String(b.barcode || '').replace(/\D/g, '') || null;
  if (barcode) {
    const ex = (await q(`SELECT ${COLS} FROM wines WHERE barcode=$1 LIMIT 1`, [barcode]))[0];
    if (ex) {
      const r = (await q(`UPDATE wines SET quantity=quantity+$1, updated_at=now() WHERE id=$2 RETURNING ${COLS}`, [qty, ex.id]))[0];
      return Response.json({ wine: withPrice(r, s), merged: true });
    }
  }
  const name = String(b.name || '').trim();
  const label = /^data:image\/(jpeg|png|webp);base64,/.test(b.label_image || '') ? b.label_image : null;
  if (!name && !barcode && !label) return Response.json({ error: 'Scan a barcode, take a photo or type a name.' }, { status: 400 });
  const hasPrice = !(b.reference_price === '' || b.reference_price == null);
  const needsFill = !hasPrice;
  const r = (await q(
    `INSERT INTO wines(barcode, name, vintage, reference_price, reference_source, claim_price, quantity, label_image, name_pending, lookup_state)
     VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING ${COLS}`,
    [barcode, name || 'Identifying…', b.vintage || null, hasPrice ? Number(b.reference_price) : null,
     b.reference_source || (hasPrice ? 'manual' : null),
     b.claim_price === '' || b.claim_price == null ? null : Number(b.claim_price), qty, label, !name, needsFill ? 'pending' : 'done']))[0];
  if (needsFill) after(() => fillWine(r.id));
  return Response.json({ wine: withPrice(r, s) });
}
