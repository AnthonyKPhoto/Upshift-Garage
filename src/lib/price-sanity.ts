// What counts as a believable product price. Anything outside this range came from misreading a page — a
// "$0.00" placeholder, a barcode / product id / phone number read as a price — and must never reach the
// tracker, a target, or an email. (A real part over $1M isn't a thing this app needs to track.)
export const MIN_PRICE = 0.01;
export const MAX_PRICE = 1_000_000;

export function isSanePrice(n: unknown): n is number {
  return typeof n === "number" && Number.isFinite(n) && n >= MIN_PRICE && n <= MAX_PRICE;
}

/** The price in a piece of page text, or null. Prefers an amount next to a currency sign. */
export function parsePrice(text: string): number | null {
  const s = String(text).replace(/\s+/g, " ");
  const toNum = (raw: string) => parseFloat(raw.replace(/,/g, ""));
  // 1) "$1,299.99", "USD 45", "€ 12,50"→12.50 isn't handled (comma-decimal shops) — dollars are what we see.
  const withSign = s.match(/(?:[$£€]|USD|CAD|AUD)\s?(\d{1,3}(?:,\d{3})+(?:\.\d{1,2})?|\d+(?:\.\d{1,2})?)/i);
  if (withSign) {
    const n = toNum(withSign[1]);
    return isSanePrice(n) ? n : null;
  }
  // 2) A bare number only when it LOOKS like a price (as in content="129.95" attributes): up to 7 digits,
  //    optional 2 decimals, and nothing else around it — so ids, SKUs and barcodes never qualify.
  const bare = s.trim().match(/^(\d{1,3}(?:,\d{3})+|\d{1,7})(?:\.(\d{1,2}))?$/);
  if (bare) {
    const n = toNum(bare[0]);
    return isSanePrice(n) ? n : null;
  }
  return null;
}
