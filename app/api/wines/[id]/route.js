import { after } from 'next/server';
import { q } from '@/lib/db';
import { fillWine } from '@/lib/fill';
import { requireUser } from '@/lib/auth';
import { loadSettings } from '@/lib/settings';
import { priceFor } from '@/lib/pricing';
import { COLS, slim } from '@/lib/wines';

export const maxDuration = 60;
const num = (v) => (v === '' || v == null ? null : Number(v));

export async function PATCH(req, { params }) {
  const { error } = await requireUser(); if (error) return error;
  const { id } = await params;
  const b = await req.json();
  const cur = (await q('SELECT * FROM wines WHERE id=$1', [id]))[0];
  if (!cur) return Response.json({ error: 'not found' }, { status: 404 });
  const refGiven = 'reference_price' in b;
  const ref = refGiven ? num(b.reference_price) : cur.reference_price;
  const next = {
    name: b.name ? String(b.name).trim() : cur.name,
    vintage: b.vintage ?? cur.vintage,
    quantity: b.quantity != null ? Math.max(parseInt(b.quantity) || 0, 0) : cur.quantity,
    reference_price: ref,
    reference_source: refGiven ? (ref == null ? null : b.reference_source || 'manual') : cur.reference_source,
    claim_price: 'claim_price' in b ? num(b.claim_price) : cur.claim_price,
    name_pending: b.name ? false : cur.name_pending,
    // typing a price (or a real claim price) clears the "needs price" flag
    label_image: /^data:image\/(jpeg|png|webp);base64,/.test(b.label_image || '') ? b.label_image : cur.label_image,
    lookup_state: (ref != null || ('claim_price' in b && num(b.claim_price) != null)) && cur.lookup_state !== 'pending' ? 'done' : cur.lookup_state,
  };
  // a new photo of a still-unidentified bottle: try to identify it again in the background
  const retry = next.label_image !== cur.label_image && next.name_pending && next.lookup_state !== 'done';
  if (retry) next.lookup_state = 'pending';
  const r = (await q(
    `UPDATE wines SET name=$1, vintage=$2, quantity=$3, reference_price=$4, reference_source=$5, claim_price=$6, name_pending=$7, lookup_state=$8, label_image=$10,
       lookup_note=CASE WHEN $8='done' THEN NULL ELSE lookup_note END, updated_at=now() WHERE id=$9 RETURNING ${COLS}`,
    [next.name, next.vintage, next.quantity, next.reference_price, next.reference_source, next.claim_price, next.name_pending, next.lookup_state, id, next.label_image]))[0];
  if (retry) after(() => fillWine(r.id));
  const x = slim(r);
  return Response.json({ wine: { ...x, calc: priceFor(x, await loadSettings()) } });
}

// Delete a wine. Anyone with access may remove a bottle that has no price/name found yet (the "Needs price" / "To identify" lists);
// removing a wine that is in stock is owner-only. Past sales are kept (they store the wine name), only the link to the wine is cleared.
export async function DELETE(_req, { params }) {
  const { error, user } = await requireUser(); if (error) return error;
  const { id } = await params;
  const w = (await q('SELECT id, lookup_state, name_pending FROM wines WHERE id=$1', [id]))[0];
  if (!w) return Response.json({ error: 'not found' }, { status: 404 });
  if (w.lookup_state !== 'needs_price' && user.role !== 'owner') return Response.json({ error: 'Only the owner can remove wines that are in stock.' }, { status: 403 });
  await q('UPDATE sales SET wine_id=NULL WHERE wine_id=$1', [id]);
  await q('DELETE FROM wines WHERE id=$1', [id]);
  return Response.json({ ok: true });
}
