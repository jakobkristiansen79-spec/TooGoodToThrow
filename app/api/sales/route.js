import { q } from '@/lib/db';
import { requireUser } from '@/lib/auth';
import { loadSettings } from '@/lib/settings';
import { priceFor } from '@/lib/pricing';

export async function GET() {
  const { error } = await requireUser(); if (error) return error;
  const sales = await q('SELECT * FROM sales ORDER BY sold_at DESC LIMIT 200');
  const t = (await q(`SELECT COALESCE(SUM(qty),0)::int AS bottles, COALESCE(SUM(qty*unit_price),0) AS revenue,
    COALESCE(SUM(qty*unit_cost),0) AS cost, COALESCE(SUM(qty*unit_markup),0) AS markup FROM sales`))[0];
  return Response.json({ sales, totals: { bottles: t.bottles, revenue: Number(t.revenue), cost: Number(t.cost), markup: Number(t.markup) } });
}

export async function POST(req) {
  const { user, error } = await requireUser(); if (error) return error;
  const { wine_id, qty, price } = await req.json();
  const n = parseInt(qty);
  if (!(n > 0)) return Response.json({ error: 'quantity must be positive' }, { status: 400 });
  const w = (await q('SELECT * FROM wines WHERE id=$1', [wine_id]))[0];
  if (!w) return Response.json({ error: 'wine not found' }, { status: 404 });
  const calc = priceFor(w, await loadSettings());
  if (!calc) return Response.json({ error: 'No price yet - add a reference price or claim price first.' }, { status: 422 });
  const unitPrice = price != null && price !== '' ? Number(price) : calc.price; // allow a manual override of the sale price
  // Atomic stock decrement: fails if there is not enough stock.
  const upd = await q('UPDATE wines SET quantity=quantity-$1, updated_at=now() WHERE id=$2 AND quantity >= $1 RETURNING quantity', [n, w.id]);
  if (!upd.length) return Response.json({ error: `Only ${w.quantity} in stock.` }, { status: 409 });
  await q(`INSERT INTO sales(wine_id, wine_name, qty, unit_cost, unit_markup, unit_price, sold_by) VALUES($1,$2,$3,$4,$5,$6,$7)`,
    [w.id, w.name, n, calc.cost, Math.round((unitPrice - calc.cost) * 100) / 100, unitPrice, user.name]);
  return Response.json({ ok: true, remaining: upd[0].quantity });
}
