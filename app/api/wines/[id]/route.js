import { q } from '@/lib/db';
import { requireUser } from '@/lib/auth';
import { loadSettings } from '@/lib/settings';
import { priceFor } from '@/lib/pricing';

const num = (v) => (v === '' || v == null ? null : Number(v));

export async function PATCH(req, { params }) {
  const { error } = await requireUser(); if (error) return error;
  const { id } = await params;
  const b = await req.json();
  const cur = (await q('SELECT * FROM wines WHERE id=$1', [id]))[0];
  if (!cur) return Response.json({ error: 'not found' }, { status: 404 });
  const next = {
    name: b.name ?? cur.name,
    vintage: b.vintage ?? cur.vintage,
    quantity: b.quantity != null ? Math.max(parseInt(b.quantity) || 0, 0) : cur.quantity,
    reference_price: 'reference_price' in b ? num(b.reference_price) : cur.reference_price,
    reference_source: 'reference_price' in b ? (b.reference_source || 'manual') : cur.reference_source,
    claim_price: 'claim_price' in b ? num(b.claim_price) : cur.claim_price,
  };
  const r = (await q(
    `UPDATE wines SET name=$1, vintage=$2, quantity=$3, reference_price=$4, reference_source=$5, claim_price=$6 WHERE id=$7 RETURNING *`,
    [next.name, next.vintage, next.quantity, next.reference_price, next.reference_source, next.claim_price, id]))[0];
  return Response.json({ wine: { ...r, calc: priceFor(r, await loadSettings()) } });
}
