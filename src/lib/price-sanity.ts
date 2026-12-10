// What counts as a believable product price. Anything outside this range came from misreading a page — a
// "$0.00" placeholder, a barcode / product id / phone number read as a price — and must never reach the
// tracker, a target, or an email. (A real part over $1M isn't a thing this app needs to track.)
export const MIN_PRICE = 0.01;
export const MAX_PRICE = 1_000_000;

export function isSanePrice(n: unknown): n is number {
  return typeof n === "number" && Number.isFinite(n) && n >= MIN_PRICE && n <= MAX_PRICE;
}

// Reading an amount out of page text lives in src/lib/page-price.ts (parsePrice / findMoney / exactMoney).
