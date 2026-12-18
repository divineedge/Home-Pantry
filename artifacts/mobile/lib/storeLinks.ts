const RETAILER_SEARCH_URLS: Record<string, (query: string) => string> = {
  aldi: (query) => `https://www.aldi.us/search/?q=${query}`,
  amazon: (query) => `https://www.amazon.com/s?k=${query}`,
  costco: (query) =>
    `https://www.costco.com/CatalogSearch?dept=All&keyword=${query}`,
  heb: (query) => `https://www.heb.com/search?searchTerm=${query}`,
  kroger: (query) => `https://www.kroger.com/search?query=${query}`,
  meijer: (query) => `https://www.meijer.com/shopping/search.html?query=${query}`,
  publix: (query) => `https://www.publix.com/search?searchTerm=${query}`,
  safeway: (query) => `https://www.safeway.com/shop/search-results.html?q=${query}`,
  "sam's club": (query) => `https://www.samsclub.com/s/${query}`,
  sprouts: (query) => `https://shop.sprouts.com/search?search_term=${query}`,
  target: (query) => `https://www.target.com/s?searchTerm=${query}`,
  walmart: (query) => `https://www.walmart.com/search?q=${query}`,
  wegmans: (query) => `https://www.wegmans.com/search/?query=${query}`,
  "whole foods": (query) =>
    `https://www.wholefoodsmarket.com/products?text=${query}`,
};

function encodeSearchTerm(value: string): string {
  // encodeURIComponent leaves a few punctuation characters untouched. Escape
  // those too so a product name cannot add URL syntax or query parameters.
  return encodeURIComponent(value.trim()).replace(
    /[!'()*]/g,
    (character) => `%${character.charCodeAt(0).toString(16).toUpperCase()}`,
  );
}

function retailerKey(storeName: string): string | null {
  const normalized = storeName
    .trim()
    .toLowerCase()
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[^a-z0-9]/g, "");
  return (
    Object.keys(RETAILER_SEARCH_URLS).find(
      (name) => {
        const normalizedName = name.replace(/[^a-z0-9]/g, "");
        return normalized === normalizedName || normalized.includes(normalizedName);
      },
    ) ?? null
  );
}

/**
 * Build a public product-search URL without treating it as a cart action.
 * Unknown stores use a Google site search so custom household stores still
 * receive a useful, encoded destination without accepting arbitrary URLs.
 */
export function getStoreProductSearchUrl(
  storeName: string,
  productName: string,
): string {
  const query = encodeSearchTerm(productName);
  const retailer = retailerKey(storeName);
  if (retailer) return RETAILER_SEARCH_URLS[retailer](query);

  const fallbackQuery = encodeSearchTerm(`${storeName} ${productName}`);
  return `https://www.google.com/search?q=${fallbackQuery}`;
}

export function buildShoppingListShareText(
  storeName: string,
  items: Array<{ name: string; quantity?: number | null }>,
): string {
  const lines = items.map((item) => {
    const quantity =
      item.quantity != null && item.quantity > 0 ? ` — ${item.quantity}` : "";
    return `- ${item.name}${quantity}`;
  });
  return [`${storeName} shopping list`, ...lines].join("\n");
}