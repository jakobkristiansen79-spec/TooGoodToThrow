// Google Shopping (Denmark) via a search API. Set ONE of: SERPAPI_KEY (serpapi.com) or SERPER_KEY (serper.dev).
// Returns [{shop, title, price, url, onSale, image}] - single-bottle DKK prices from every shop Google lists.
const withTimeout = (p, ms = 12000) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), ms))]);

export const shoppingConfigured = () => Boolean(process.env.SERPAPI_KEY || process.env.SERPER_KEY);

// "1.299,00 kr." / "kr 299,00" (Danish) and "299.00 kr" (plain decimal) -> number
export function priceNum(v) {
  if (typeof v === 'number') return v;
  const s = String(v ?? '').replace(/[^\d.,]/g, '');
  if (!s) return null;
  if (s.includes(',')) return Number(s.replace(/\./g, '').replace(',', '.')) || null;
  if (/\.\d{1,2}$/.test(s) && (s.match(/\./g) || []).length === 1) return Number(s) || null;
  return Number(s.replace(/\./g, '')) || null;
}

// Drop multi-packs, cases, magnums and half bottles: we want the price of one standard 75 cl bottle.
const NOT_SINGLE = /\b\d+\s*(x|stk|fl|flasker|pak|pack)\b|\bkasse|\bbox\b|\bmagnum|\bjeroboam|\b1[,.]5\s*(l|ltr|liter)\b|\b150\s*cl\b|\b3\s*(l|ltr)\b|\b37[,.]5|\b375\s*ml|\bhalv|\bgave|\bsmagekasse/i;

export async function googleShopping(query, { raw = false } = {}) {
  let items = [];
  if (process.env.SERPAPI_KEY) {
    const u = `https://serpapi.com/search.json?engine=google_shopping&q=${encodeURIComponent(query)}&gl=dk&hl=da&google_domain=google.dk&api_key=${process.env.SERPAPI_KEY}`;
    const r = await withTimeout(fetch(u));
    if (!r.ok) throw new Error(`Google Shopping ${r.status}`);
    const j = await r.json();
    if (j.error && !j.shopping_results) throw new Error(`Google Shopping: ${j.error}`);
    items = (j.shopping_results || []).map((x) => ({ title: x.title, source: x.source, price: x.extracted_price ?? priceNum(x.price),
      old: x.extracted_old_price ?? priceNum(x.old_price), url: x.product_link || x.link, image: x.thumbnail }));
  } else if (process.env.SERPER_KEY) {
    const r = await withTimeout(fetch('https://google.serper.dev/shopping', {
      method: 'POST', headers: { 'X-API-KEY': process.env.SERPER_KEY, 'content-type': 'application/json' },
      body: JSON.stringify({ q: query, gl: 'dk', hl: 'da' }),
    }));
    if (!r.ok) throw new Error(`Google Shopping ${r.status}`);
    const j = await r.json();
    items = (j.shopping || []).map((x) => ({ title: x.title, source: x.source, price: priceNum(x.price), old: null, url: x.link, image: x.imageUrl }));
  } else return [];
  return items
    .filter((x) => x.title && x.price > 0 && (raw || !NOT_SINGLE.test(x.title) || NOT_SINGLE.test(query)))
    .map((x) => ({ shop: `${x.source || 'Google Shopping'} (Google)`, title: x.title, price: x.price, url: x.url, onSale: x.old > x.price, image: x.image }));
}
