import { requireUser } from '@/lib/auth';
import { lookupPrices, nameFromBarcode } from '@/lib/lookup';

export async function GET(req) {
  const { error } = await requireUser(); if (error) return error;
  const u = new URL(req.url);
  const barcode = u.searchParams.get('barcode');
  let query = u.searchParams.get('q');
  let name = null;
  if (barcode && !query) { name = await nameFromBarcode(barcode); query = name; }
  if (!query) return Response.json({ name: null, hits: [], reference: null, note: 'Barcode not recognised - type the wine name.' });
  const res = await lookupPrices(query);
  return Response.json({ name: name || query, ...res });
}
