export const DEFAULT_SETTINGS = {
  costPct: 35, // estimated claim price = this % of the Danish shop single-bottle price
  defaultMarkup: { type: 'percent', value: 15 },
  // tiers apply to the COST price; last tier has upTo = null
  tiers: [
    { upTo: 50, type: 'fixed', value: 5 },
    { upTo: 100, type: 'percent', value: 10 },
    { upTo: 200, type: 'percent', value: 15 },
    { upTo: null, type: 'percent', value: 20 },
  ],
};

export function costFor(wine, settings) {
  if (wine.claim_price != null && wine.claim_price !== '') return Number(wine.claim_price);
  if (wine.reference_price == null || wine.reference_price === '') return null;
  return Math.round(Number(wine.reference_price) * (settings.costPct / 100) * 100) / 100;
}

export function markupFor(cost, settings) {
  const tier = (settings.tiers || []).find((t) => t.upTo == null || cost <= Number(t.upTo)) || settings.defaultMarkup;
  const m = tier.type === 'fixed' ? Number(tier.value) : cost * (Number(tier.value) / 100);
  return Math.round(m * 100) / 100;
}

export function priceFor(wine, settings) {
  const cost = costFor(wine, settings);
  if (cost == null) return null;
  const markup = markupFor(cost, settings);
  return { cost, markup, price: Math.round(cost + markup) }; // sale price rounded to whole kr
}
