// Price lookup against Danish wine shops. Each adapter returns [{shop, title, price, url, onSale}].
// Prices are single-bottle prices in DKK. Failures are swallowed per shop so one broken shop never blocks the rest.
const UA = { 'user-agent': 'Mozilla/5.0 (compatible; VinkaelderBot/0.1)' };
const withTimeout = (p, ms = 6000) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), ms))]);

const num = (s) => {
  if (s == null) return null;
  const m = String(s).replace(/\./g, '').replace(',', '.').match(/\d+(\.\d+)?/);
  return m ? Number(m[0]) : null;
};

// Shopify stores (Den Sidste Flaske): predictive search JSON.
async function shopify(shop, base, query) {
  const r = await withTimeout(fetch(`${base}/search/suggest.json?q=${encodeURIComponent(query)}&resources[type]=product&resources[limit]=8`, { headers: UA }));
  if (!r.ok) throw new Error(`${shop} ${r.status}`);
  const j = await r.json();
  return (j.resources?.results?.products || []).filter((p) => p.available !== false).map((p) => ({
    shop, title: [p.vendor && !String(p.title).toLowerCase().includes(String(p.vendor).toLowerCase()) ? p.vendor : '', p.title].filter(Boolean).join(' '),
    price: Number.parseFloat(p.price), url: base + String(p.url).split('?')[0],
    // Shopify returns plain decimals like "1599.00" (NOT Danish formatting)
    onSale: Number(p.compare_at_price_max) > Number(p.price),
  }));
}

// Generic: fetch the shop's search page and read schema.org Product JSON-LD, falling back to price meta tags.
async function generic(shop, searchUrl, query) {
  const r = await withTimeout(fetch(searchUrl.replace('{q}', encodeURIComponent(query)), { headers: UA }));
  if (!r.ok) throw new Error(`${shop} ${r.status}`);
  const html = await r.text();
  const out = [];
  for (const m of html.matchAll(/<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      const walk = (n) => {
        if (!n || typeof n !== 'object') return;
        if (Array.isArray(n)) return n.forEach(walk);
        if (n['@type'] === 'Product' && n.offers) {
          const o = Array.isArray(n.offers) ? n.offers[0] : n.offers;
          const price = num(o.price ?? o.lowPrice);
          if (price) out.push({ shop, title: n.name, price, url: n.url || o.url || searchUrl, onSale: false });
        }
        Object.values(n).forEach(walk);
      };
      walk(JSON.parse(m[1]));
    } catch {}
  }
  if (!out.length) {
    // Heuristic for classic shop themes (OpenCart etc.): split into product cards, take first link text + first kr price.
    const chunks = html.split(/(?=<(?:div|li|article)[^>]+class="[^"]*(?:product-thumb|product-layout|product-item|product-card|productlist)[^"]*")/i).slice(1, 12);
    for (const c of chunks) {
      const t = /<a[^>]+href="([^"]+)"[^>]*>\s*([^<]{4,120}?)\s*<\/a>/i.exec(c);
      const prices = [...c.matchAll(/(\d{1,3}(?:\.\d{3})*(?:,\d{1,2})?|\d+)\s*(?:kr\.?|,-|DKK)/gi)].map((m) => num(m[1])).filter(Boolean);
      if (t && prices.length) out.push({ shop, title: t[2].replace(/&amp;/g, '&'), price: Math.min(...prices.slice(0, 2)), url: new URL(t[1], searchUrl).href, onSale: prices.length > 1 && prices[0] !== prices[1] });
    }
  }
  return out.slice(0, 5);
}

// Den Sidste Flaske, Theis Vine and Laudrup Vin all run Shopify (verified: suggest.json returns products).
const SHOPS = [
  ['Den Sidste Flaske', (q) => shopify('Den Sidste Flaske', 'https://densidsteflaske.dk', q)],
  ['Theis Vine', (q) => shopify('Theis Vine', 'https://www.theis-vine.dk', q)],
  ['Laudrup Vin', (q) => shopify('Laudrup Vin', 'https://laudrup.dk', q)],
  ['Jysk Vin', (q) => generic('Jysk Vin', 'https://www.jyskvin.dk/index.php?route=product/search&search={q}', q)],
  ['Philipsen Wine', (q) => generic('Philipsen Wine', 'https://philipsonwine.com/Default.aspx?ID=32541&q={q}', q)],
  ['Supervin', (q) => generic('Supervin', 'https://www.supervin.dk/searchpage?Products_dk%5Bquery%5D={q}', q)],
];

const STOP = new Set(['vin', 'wine', 'wines', 'rodvin', 'hvidvin', 'rose', 'rouge', 'blanc', 'cl', 'ml', 'l', 'the', 'de', 'di', 'del', 'della', 'la', 'le', 'et', 'og', '75', '750', '75cl']);
const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter(Boolean);
const keyWords = (s) => norm(s).filter((w) => !STOP.has(w) && !/^\d+(cl|ml)$/.test(w));
function score(query, title) {
  const qt = keyWords(query), tt = new Set(norm(title));
  if (!qt.length) return 0;
  return qt.filter((w) => tt.has(w)).length / qt.length;
}

async function runShops(query) {
  const settled = await Promise.allSettled(SHOPS.map(([, f]) => f(query)));
  const status = settled.map((s, i) => ({ shop: SHOPS[i][0], ok: s.status === 'fulfilled', count: s.status === 'fulfilled' ? s.value.length : 0, error: s.status === 'rejected' ? String(s.reason?.message || s.reason) : null }));
  return { all: settled.filter((s) => s.status === 'fulfilled').flatMap((s) => s.value), status };
}

export async function lookupPrices(query) {
  // Try the full name first, then progressively shorter queries (first 4, then 3 key words) - shops search literally.
  const words = keyWords(query);
  const tries = [query, words.slice(0, 4).join(' '), words.slice(0, 3).join(' ')].filter((x, i, a) => x && a.indexOf(x) === i);
  let hits = [], status = [];
  for (const q of tries) {
    const r = await runShops(q); status = r.status;
    hits = r.all.map((h) => ({ ...h, match: score(query, h.title) })).filter((h) => h.price > 0 && h.match >= 0.5)
      .sort((a, b) => b.match - a.match || a.price - b.price);
    if (hits.length) break;
  }
  // Reference = lowest NON-sale single-bottle price among the best matches; fall back to a sale price if that is all there is.
  const top = hits.length ? hits[0].match : 0;
  const good = hits.filter((h) => h.match >= Math.max(0.5, top - 0.15));
  const regular = good.filter((h) => !h.onSale);
  const pick = (regular.length ? regular : good).slice().sort((a, b) => a.price - b.price)[0] || null;
  return { hits, reference: pick, shops: status, shopsFailed: status.filter((s) => !s.ok).length };
}

export async function nameFromBarcode(barcode) {
  try {
    const r = await withTimeout(fetch(`https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(barcode)}.json?fields=product_name,brands,quantity`, { headers: UA }));
    const j = await r.json();
    if (j.status === 1 && j.product?.product_name) return [j.product.brands, j.product.product_name].filter(Boolean).join(' ');
  } catch {}
  return null;
}
