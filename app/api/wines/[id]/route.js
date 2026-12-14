import { q } from '@/lib/db';
import { requireUser } from '@/lib/auth';
import { loadSettings } from '@/lib/settings';
import { priceFor } from '@/lib/pricing';
import { COLS, slim } from '@/lib/wines';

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
    lookup_state: (ref != null || ('claim_price' in b && num(b.claim_price) != null)) && cur.lookup_state !== 'pending' ? 'done' : cur.lookup_state,
  };
  const r = (await q(
    `UPDATE wines SET name=$1, vintage=$2, quantity=$3, reference_price=$4, reference_source=$5, claim_price=$6, name_pending=$7, lookup_state=$8,
       lookup_note=CASE WHEN $8='done' THEN NULL ELSE lookup_note END WHERE id=$9 RETURNING ${COLS}`,
    [next.name, next.vintage, next.quantity, next.reference_price, next.reference_source, next.claim_price, next.name_pending, next.lookup_state, id]))[0];
  const x = slim(r);
  return Response.json({ wine: { ...x, calc: priceFor(x, await loadSettings()) } });
}
