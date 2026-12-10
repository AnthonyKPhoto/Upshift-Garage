// Reading the product price off a shop page that publishes no structured data (no JSON-LD, not Shopify, no
// price meta tags) — the last-resort path in scraper.ts.
//
// The old approach took the FIRST element whose class contained "price". On real shops that is often a tile in a
// "customers also purchased" box (usrallyteam.com: $250, $35… rotating), and on others a price box whose text runs
// together ("699€29%499€" on dmc-tuning.de) got misread as €29. So instead: collect every element whose own text
// is exactly one money amount, drop the ones in recommendation / navigation / cart areas, treat crossed-out or
// "was/compare/old" ones as the list price, and score the rest by being in a price box, near the product title,
// and appearing more than once (the real price is often shown twice).
import { isSanePrice } from "@/lib/price-sanity";

export interface Money { amount: number; currency: string | null }

const SYMBOL_CURRENCY: Record<string, string> = { "$": "USD", "€": "EUR", "£": "GBP" };
const CODES = "USD|EUR|GBP|CAD|AUD|CHF|SEK|NOK|DKK|PLN|JPY";

/** "1,299.99" / "1.299,99" / "499" / "12,50" → number (decimal comma understood when it's followed by 1–2 digits). */
export function parseNumber(raw: string): number | null {
  const s = raw.trim();
  let n: number;
  if (/^\d{1,3}(?:\.\d{3})+,\d{1,2}$/.test(s) || /^\d+,\d{1,2}$/.test(s)) n = parseFloat(s.replace(/\./g, "").replace(",", "."));
  else if (/^\d{1,3}(?:\.\d{3})+$/.test(s)) n = parseFloat(s.replace(/\./g, ""));          // 1.299 (thousands dot, EU)
  else if (/^\d{1,3}(?:,\d{3})+(?:\.\d{1,2})?$/.test(s) || /^\d+(?:\.\d{1,2})?$/.test(s)) n = parseFloat(s.replace(/,/g, ""));
  else return null;
  return Number.isFinite(n) ? n : null;
}

const NUM = String.raw`\d{1,3}(?:[.,]\d{3})+(?:[.,]\d{1,2})?|\d+(?:[.,]\d{1,2})?`;
// A sign BEFORE the number ($269.00, € 499, EUR 45) or AFTER it (499€, 1.299,00 €, 45 EUR). The number must not
// run into a "%" or more digits — that's how "699€29%499€" used to yield €29.
const MONEY_RE = new RegExp(
  String.raw`(?:([$€£])|\b(${CODES})\b)\s?(${NUM})(?![\d%])` + "|" + String.raw`(?<![\d.,])(${NUM})\s?(?:([€£$])|\b(${CODES})\b)(?![A-Za-z%])`,
  "gi"
);

/** Every money amount in a piece of text, in order. */
export function findMoney(text: string): Money[] {
  const out: Money[] = [];
  for (const m of Array.from(String(text).replace(/\s+/g, " ").matchAll(MONEY_RE))) {
    const num = m[3] ?? m[4];
    const sym = m[1] ?? m[5];
    const code = (m[2] ?? m[6])?.toUpperCase();
    const amount = num ? parseNumber(num) : null;
    if (amount != null && isSanePrice(amount)) out.push({ amount, currency: code ?? (sym ? SYMBOL_CURRENCY[sym] : null) ?? null });
  }
  return out;
}

/** The first amount in a piece of text (a sign or currency code required), else the text when it is nothing but a
 *  plain number such as a `content="129.95"` attribute. ids / barcodes / percentages never parse. */
export function parsePrice(text: string): number | null {
  const m = findMoney(text)[0];
  if (m) return m.amount;
  const bare = String(text).trim();
  if (!/^\d{1,7}(?:[.,]\d{1,2})?$|^\d{1,3}(?:,\d{3})+(?:\.\d{1,2})?$/.test(bare)) return null;
  const n = parseNumber(bare);
  return n != null && isSanePrice(n) ? n : null;
}

/** The text is exactly one amount (optionally after a short label like "Price:"), or null. */
export function exactMoney(text: string): Money | null {
  const t = String(text).replace(/\s+/g, " ").trim().replace(new RegExp("^[\\p{L} ]{1,24}:\\s*", "u"), "");
  if (!t || t.length > 24) return null;
  const all = findMoney(t);
  if (all.length !== 1) return null;
  // nothing else in the text but the amount, its sign/code and separators
  const rest = t.replace(MONEY_RE, "").replace(/[\s*]/g, "");
  return rest === "" ? all[0] : null;
}

// Areas that list OTHER products or are page chrome. Matched against the class/id words of every ancestor.
const EXCLUDE_WORDS = new Set([
  "related", "recommended", "recommendations", "similar", "upsell", "upsells", "crosssell", "purchased", "viewed",
  "bestsellers", "bestseller", "featured", "carousel", "slider", "swiper", "sidebar", "sidebox", "footer", "header",
  "nav", "navbar", "menu", "breadcrumb", "breadcrumbs", "minicart", "newsletter", "shipping", "reviews",
]);
const EXCLUDE_RE = /also-?purchased|also-?bought|you-?may|related|recommend|upsell|cross-?sell|mini-?cart|cart-?drawer/i;
const STRUCK_WORDS = new Set(["old", "was", "compare", "regular", "strike", "strikethrough", "before", "msrp", "original", "rrp", "uvp"]);
const STRUCK_TAGS = new Set(["del", "s", "strike"]);

const words = (s: string) => s.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);

interface Cand { el: unknown; money: Money; struck: boolean; inPriceBox: boolean; idx: number; chain: unknown[] }

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function findPagePrice($: any): { price: number; listPrice: number | null; currency: string | null } | null {
  const cands: Cand[] = [];
  let idx = 0;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  $("body *").each((_: number, el: any) => {
    const tag = String(el.tagName || "").toLowerCase();
    if (tag === "script" || tag === "style" || tag === "noscript" || tag === "option") return;
    const own = $(el).clone().children().remove().end().text();
    const money = exactMoney(own);
    if (!money) return;
    const chain: unknown[] = [];
    let struck = false, inPriceBox = false, excluded = false, depth = 0;
    for (let c = $(el); c.length && String(c.prop("tagName")).toLowerCase() !== "body"; c = c.parent(), depth++) {
      chain.push(c[0]);
      const t = String(c.prop("tagName")).toLowerCase();
      const attr = `${c.attr("id") || ""} ${c.attr("class") || ""}`;
      const w = words(attr);
      if (t === "nav" || t === "footer" || t === "header" || t === "aside" || w.some((x) => EXCLUDE_WORDS.has(x)) || EXCLUDE_RE.test(attr)) { excluded = true; break; }
      if (depth <= 3 && (STRUCK_TAGS.has(t) || w.some((x) => STRUCK_WORDS.has(x)) || /line-through/i.test(c.attr("style") || ""))) struck = true;
      if (depth <= 6 && /price/i.test(attr)) inPriceBox = true;
    }
    if (!excluded) cands.push({ el, money, struck, inPriceBox, idx: idx++, chain });
  });
  if (cands.length === 0) return null;

  const lcaDepth = (a: Cand, b: Cand) => {
    for (let i = 0; i < a.chain.length; i++) { const j = b.chain.indexOf(a.chain[i]); if (j >= 0) return Math.max(i, j); }
    return 99;
  };

  // Two different amounts sitting together with a matching "-NN %" badge: the lower is the price, the higher the
  // crossed-out one (dmc-tuning.de: 699€ · 29% · 499€ — no markup says which is struck).
  for (let i = 0; i < cands.length; i++) for (let j = i + 1; j < cands.length; j++) {
    const a = cands[i], b = cands[j];
    if (a.money.amount === b.money.amount || lcaDepth(a, b) > 4) continue;
    const hi = Math.max(a.money.amount, b.money.amount), lo = Math.min(a.money.amount, b.money.amount);
    // the shared container's text
    let box = $(a.el); for (let k = 0; k < lcaDepth(a, b); k++) box = box.parent();
    const pct = String(box.text()).match(/(\d{1,2})\s?%/);
    if (pct && Math.abs(Number(pct[1]) - Math.round((1 - lo / hi) * 100)) <= 1) {
      return { price: lo, listPrice: hi, currency: a.money.currency ?? b.money.currency };
    }
  }

  // Score the rest: in a price box, near the product title, shown more than once, earlier on the page.
  const h1 = $("h1").first();
  const h1Chain: unknown[] = [];
  for (let c = h1; c.length && String(c.prop("tagName")).toLowerCase() !== "body"; c = c.parent()) h1Chain.push(c[0]);
  const nearTitle = (c: Cand) => {
    if (!h1Chain.length) return 0;
    for (let i = 0; i < c.chain.length; i++) { const j = h1Chain.indexOf(c.chain[i]); if (j >= 0) return Math.max(0, 3 - Math.max(i, j) / 3); }
    return 0;
  };
  const live = cands.filter((c) => !c.struck);
  if (live.length === 0) return null;
  const count = (c: Cand) => live.filter((x) => x.money.amount === c.money.amount).length;
  const score = (c: Cand) => (c.inPriceBox ? 3 : 0) + nearTitle(c) + Math.min(2, count(c) - 1) - c.idx * 0.001;
  const best = live.reduce((a, b) => (score(b) > score(a) ? b : a));

  // A crossed-out amount right next to it, and higher, is the list price.
  const was = cands.filter((c) => c.struck && c.money.amount > best.money.amount && lcaDepth(c, best) <= 4)
    .sort((x, y) => lcaDepth(x, best) - lcaDepth(y, best))[0];
  return { price: best.money.amount, listPrice: was ? was.money.amount : null, currency: best.money.currency };
}
