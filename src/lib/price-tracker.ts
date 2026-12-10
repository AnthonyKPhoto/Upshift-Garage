import { prisma } from "@/lib/prisma";
import { scrapeProduct } from "@/lib/scraper";
import { sendMail, isSmtpConfigured } from "@/lib/mailer";
import { stockState } from "@/lib/stock";
import { normalizeProductUrl, DONE_STATUSES } from "@/lib/product-links";
import { isSanePrice } from "@/lib/price-sanity";

// Everything the Product Tracker does server-side: reading/saving the alert
// settings, refreshing a product's price, deciding whether an email is due, and
// the background check run by src/instrumentation.ts.

// ── Settings (stored in the generic Setting table) ───────────────────────────

const SETTINGS_KEY = "price_alerts";

export interface PriceAlertSettings {
  /** Master switch for emails. Off by default — nothing is ever sent unless the user turns it on. */
  emailEnabled: boolean;
  /** Who gets the emails. If empty, admins with an email address on file are used. */
  recipients: string[];
  /** Re-check products in the background, even when nobody has the app open. */
  autoCheck: boolean;
  /** How often each product is re-checked (hours). */
  intervalHours: number;
  /** Also email when a product drops by at least this % since its last check (0 = off). */
  dropPercent: number;
  /** Stop tracking a product once the mod it's linked to is Purchased / Installed / Removed. */
  autoRemoveBought: boolean;
}

export const DEFAULT_PRICE_ALERT_SETTINGS: PriceAlertSettings = {
  emailEnabled: false,
  recipients: [],
  autoCheck: true,
  intervalHours: 12,
  dropPercent: 0,
  autoRemoveBought: true,
};

const EMAIL_RE = /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/;

export function sanitizeSettings(input: Partial<PriceAlertSettings>, base: PriceAlertSettings): PriceAlertSettings {
  const next = { ...base };
  if (typeof input.emailEnabled === "boolean") next.emailEnabled = input.emailEnabled;
  if (typeof input.autoCheck === "boolean") next.autoCheck = input.autoCheck;
  if (typeof input.autoRemoveBought === "boolean") next.autoRemoveBought = input.autoRemoveBought;
  if (Array.isArray(input.recipients)) {
    next.recipients = Array.from(new Set(
      input.recipients.map((r) => String(r).trim()).filter((r) => EMAIL_RE.test(r) && r.length <= 254)
    )).slice(0, 10);
  }
  if (typeof input.intervalHours === "number" && Number.isFinite(input.intervalHours)) {
    next.intervalHours = Math.min(168, Math.max(1, Math.round(input.intervalHours)));
  }
  if (typeof input.dropPercent === "number" && Number.isFinite(input.dropPercent)) {
    next.dropPercent = Math.min(90, Math.max(0, Math.round(input.dropPercent)));
  }
  return next;
}

export async function getPriceAlertSettings(): Promise<PriceAlertSettings> {
  const row = await prisma.setting.findUnique({ where: { key: SETTINGS_KEY } }).catch(() => null);
  if (!row) return { ...DEFAULT_PRICE_ALERT_SETTINGS };
  try {
    return sanitizeSettings(JSON.parse(row.value), DEFAULT_PRICE_ALERT_SETTINGS);
  } catch {
    return { ...DEFAULT_PRICE_ALERT_SETTINGS };
  }
}

export async function savePriceAlertSettings(input: Partial<PriceAlertSettings>): Promise<PriceAlertSettings> {
  const next = sanitizeSettings(input, await getPriceAlertSettings());
  const value = JSON.stringify(next);
  await prisma.setting.upsert({
    where: { key: SETTINGS_KEY },
    update: { value },
    create: { key: SETTINGS_KEY, value },
  });
  return next;
}

/** Recipients to actually use: the configured list, else admin accounts that have an email. */
export async function resolveRecipients(settings: PriceAlertSettings): Promise<string[]> {
  if (settings.recipients.length > 0) return settings.recipients;
  const admins = await prisma.user
    .findMany({ where: { role: "admin", email: { not: null } }, select: { email: true } })
    .catch(() => []);
  return admins.map((a) => a.email!).filter(Boolean);
}

// ── Refreshing one product ───────────────────────────────────────────────────

const PRODUCT_INCLUDE = { priceHistory: { orderBy: { createdAt: "desc" as const }, take: 60 } };
const DAY_MS = 24 * 60 * 60 * 1000;

function isPlaceholderTitle(t: string | null | undefined): boolean {
  return !t || t === "Unknown Product" || /^Product from /.test(t);
}

/**
 * Re-scrapes a product and updates it.
 *
 * Unlike the old inline logic this never destroys good data: a failed fetch,
 * or a page where no price could be read, only records `lastError` — the
 * previous price, title and image are kept. All-time low/high are only ever
 * widened, and a history point is only written when the price actually moved
 * (or once a day), so the chart isn't a flat line of duplicates.
 */
export async function refreshProduct(id: string) {
  const p = await prisma.trackedProduct.findUnique({ where: { id } });
  if (!p) return null;
  const now = new Date();

  let scraped;
  try {
    scraped = await scrapeProduct(p.url);
  } catch (err) {
    return prisma.trackedProduct.update({
      where: { id },
      data: { lastChecked: now, lastError: err instanceof Error ? err.message : "Check failed" },
      include: PRODUCT_INCLUDE,
    });
  }

  if (scraped.failed) {
    return prisma.trackedProduct.update({
      where: { id },
      data: { lastChecked: now, lastError: scraped.error ?? "Couldn't load the page" },
      include: PRODUCT_INCLUDE,
    });
  }

  const data: Record<string, unknown> = {
    lastChecked: now,
    lastError: null,
    title: isPlaceholderTitle(scraped.title) ? undefined : scraped.title,
    brand: scraped.brand || undefined,
    imageUrl: scraped.imageUrl || undefined,
    description: scraped.description || undefined,
    availability: scraped.availability || undefined,
    sku: scraped.sku || undefined,
  };

  const price = isSanePrice(scraped.price) ? scraped.price : null;
  if (price == null) {
    data.lastError = "Couldn't read a price from this page";
  } else {
    data.listPrice = scraped.listPrice ?? null; // cleared again when the sale ends
    data.priceSource = scraped.priceSource ?? null;
    data.currency = scraped.currency ?? null;
    const changed = p.currentPrice == null || Math.abs(p.currentPrice - price) > 0.004;
    data.currentPrice = price;
    // The number now comes from somewhere else on the page (or, for products tracked before this was recorded,
    // from the old "cheapest variant" logic). Old and new prices may be measuring different things, so start the
    // low/high/previous figures over instead of reporting the difference as a drop or rise.
    const rebaseline = !!scraped.priceSource && p.priceSource !== scraped.priceSource;
    if (rebaseline) {
      data.previousPrice = null;
      data.lowestPrice = price;
      data.highestPrice = price;
      // …and the alert baseline too — whichever refresh notices the change first (a page-load refresh or the
      // background check), the background check must not then compare the new number with the old one.
      data.evalPrice = price;
      data.pendingPrice = null;
      // A target set while the old (possibly wrong) price was being read may already be "met" by the corrected
      // price. That's not news — count it as already notified; it re-arms normally once the price goes above it.
      if (p.alertThreshold != null && price <= p.alertThreshold) data.lastNotifiedPrice = price;
      data.saleSeen = isOnSale({ currentPrice: price, listPrice: scraped.listPrice ?? null });
      const st = stockState(scraped.availability);
      if (st) data.stockSeen = st;
    } else {
      if (changed && p.currentPrice != null) data.previousPrice = p.currentPrice;
      // A 40 %+ drop isn't a new all-time low until a background check has confirmed it (see runPriceCheck) —
      // otherwise a one-off misread would show as "Lowest yet" forever.
      const unconfirmedBigDrop = p.currentPrice != null && price < p.currentPrice * 0.6 &&
        !(p.pendingPrice != null && Math.abs(p.pendingPrice - price) <= Math.max(0.5, price * 0.01));
      if (!unconfirmedBigDrop && (p.lowestPrice == null || price < p.lowestPrice)) data.lowestPrice = price;
      if (p.highestPrice == null || price > p.highestPrice) data.highestPrice = price;
    }

    const last = await prisma.priceHistory.findFirst({ where: { productId: id }, orderBy: { createdAt: "desc" } });
    if (changed || !last || now.getTime() - last.createdAt.getTime() > DAY_MS) {
      data.priceHistory = { create: { price } };
    }
  }

  return prisma.trackedProduct.update({ where: { id }, data, include: PRODUCT_INCLUDE });
}

// ── Alert evaluation ─────────────────────────────────────────────────────────

export interface AlertItem {
  id: string;
  title: string;
  url: string;
  vendor: string | null;
  price: number;
  previousPrice: number | null;
  threshold: number | null;
  reason: "threshold" | "drop" | "restock" | "sale";
  /** ISO currency of the shop's prices (null = the app's default, shown as $). */
  currency?: string | null;
  /** The shop's crossed-out "was" price, for sale alerts. */
  listPrice?: number | null;
  /** Which of your cars (and mods) this product is for — filled in just before the email is built. */
  forMods?: { vehicle: string; mod: string; status: string }[];
  /** A restock email that ALSO happens to be at/below the target price. */
  targetHit?: boolean;
}

/** On sale = the shop shows a "was" price at least 3% (and 50¢) above the current price. */
export function isOnSale(p: { currentPrice: number | null; listPrice?: number | null }): boolean {
  return p.currentPrice != null && p.listPrice != null && p.listPrice - p.currentPrice >= Math.max(0.5, p.listPrice * 0.03);
}

type Tracked = NonNullable<Awaited<ReturnType<typeof refreshProduct>>>;

/**
 * Decides whether `after` (the product post-refresh) warrants an email.
 *
 * `before` is the state as of the last BACKGROUND check (not the last refresh of
 * any kind) — otherwise opening the page, which silently refreshes stale
 * products, would swallow a drop or restock before the background job saw it.
 *
 * Target price: emails once when the price first reaches the target, again only
 * if it drops lower, and re-arms once the price rises back above the target.
 * Restock: emails when a product we last saw out of stock is now available.
 */
export function evaluateAlert(
  before: { price: number | null; stock: "in" | "out" | null; sale?: boolean },
  after: Tracked,
  settings: PriceAlertSettings
): { item: AlertItem | null; rearm: boolean } {
  const price = after.currentPrice;
  // No email ever goes out about an impossible price or an impossible target.
  if (!isSanePrice(price)) return { item: null, rearm: false };
  if (after.alertThreshold != null && !isSanePrice(after.alertThreshold)) return { item: null, rearm: false };

  const tripped = after.alertThreshold != null && price <= after.alertThreshold;
  const rearm = !tripped && after.lastNotifiedPrice != null;
  if (!settings.emailEnabled) return { item: null, rearm };

  const base = {
    id: after.id, title: after.title, url: after.url, vendor: after.vendor, currency: after.currency,
    price, previousPrice: before.price, threshold: after.alertThreshold,
  };

  const thresholdDue = after.notifyEmail && tripped && (after.lastNotifiedPrice == null || price < after.lastNotifiedPrice - 0.005);

  // Sale: the shop now shows a crossed-out higher price and it wasn't on sale at the last background check
  const onSale = isOnSale(after);
  if (after.notifySale && onSale && !before.sale && !thresholdDue) {
    return { rearm, item: { ...base, reason: "sale", listPrice: after.listPrice } };
  }

  if (after.notifyRestock && before.stock === "out" && stockState(after.availability) === "in") {
    return { rearm: false, item: { ...base, reason: "restock", targetHit: thresholdDue } };
  }
  if (thresholdDue) return { rearm: false, item: { ...base, reason: "threshold" } };

  if (after.notifyEmail && settings.dropPercent > 0 && before.price != null && before.price > 0 && price < before.price) {
    const dropPct = ((before.price - price) / before.price) * 100;
    if (dropPct >= settings.dropPercent) return { rearm, item: { ...base, reason: "drop" } };
  }
  return { item: null, rearm };
}

// ── Email ────────────────────────────────────────────────────────────────────

// Titles/vendors come from scraped web pages — untrusted. Always escape.
function esc(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}
const money = (n: number, currency?: string | null) => {
  try { return new Intl.NumberFormat("en-US", { style: "currency", currency: currency && /^[A-Z]{3}$/.test(currency) ? currency : "USD" }).format(n); }
  catch { return `$${n.toFixed(2)}`; }
};
const safeHref = (u: string) => (/^https?:\/\//i.test(u) ? esc(u) : "#");

export function buildAlertEmail(items: AlertItem[], appUrl?: string) {
  const allRestock = items.every((i) => i.reason === "restock");
  const subject =
    items.length === 1
      ? items[0].reason === "restock"
        ? `Back in stock: ${items[0].title.slice(0, 80)} (${money(items[0].price, items[0].currency)})`
        : items[0].reason === "sale"
        ? `On sale: ${items[0].title.slice(0, 80)} is ${money(items[0].price, items[0].currency)}${items[0].forMods?.[0] ? ` — for your ${items[0].forMods[0].vehicle}` : ""}`
        : `Price alert: ${items[0].title.slice(0, 80)} is now ${money(items[0].price, items[0].currency)}`
      : allRestock
        ? `${items.length} products are back in stock`
        : `Price alerts: ${items.length} updates on your tracked products`;
  const tag = (i: AlertItem) => (i.reason === "restock" ? "Back in stock" : i.reason === "sale" ? "On sale" : i.reason === "drop" ? "Price dropped" : "Target reached");
  const wasPrice = (i: AlertItem) => (i.reason === "sale" && i.listPrice ? i.listPrice : i.previousPrice != null && i.previousPrice !== i.price ? i.previousPrice : null);
  const saveLine = (i: AlertItem) => (i.reason === "sale" && i.listPrice && i.listPrice > i.price
    ? `save ${money(i.listPrice - i.price, i.currency)} (${Math.round(((i.listPrice - i.price) / i.listPrice) * 100)}% off)` : "");
  const forLine = (i: AlertItem) => (i.forMods ?? []).map((m) => `${m.vehicle} — ${m.mod}`).join("; ");

  const text =
    items
      .map((i) => {
        const w = wasPrice(i);
        const was = w != null ? ` (was ${money(w, i.currency)})` : "";
        const tgt = i.reason === "threshold" && i.threshold != null ? ` — your alert: ${money(i.threshold, i.currency)}` : "";
        const save = saveLine(i) ? ` — ${saveLine(i)}` : "";
        const f = forLine(i);
        return `• [${tag(i)}] ${i.title}\n  ${money(i.price, i.currency)}${was}${save}${tgt}${f ? `\n  For: ${f}` : ""}\n  ${i.url}`;
      })
      .join("\n\n") + (appUrl ? `\n\nOpen your tracker: ${appUrl}/products` : "") +
    "\n\nYou're getting this because email price alerts are on in Upshift Garage (Settings → Price Alerts).";

  const rows = items
    .map((i) => {
      const w = wasPrice(i);
      const was = w != null ? `<span style="color:#888;text-decoration:line-through">${money(w, i.currency)}</span> ` : "";
      const save = saveLine(i) ? `<div style="color:#16a34a;font-size:12px;font-weight:600">${esc(saveLine(i))}</div>` : "";
      const forMods = (i.forMods ?? []).length
        ? `<div style="margin-top:6px;font-size:12px;color:#444">🚗 For: ${(i.forMods ?? []).map((m) => `<strong>${esc(m.vehicle)}</strong> — ${esc(m.mod)}`).join("<br>&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;")}</div>` : "";
      const tgt = i.reason === "threshold" && i.threshold != null
        ? `<div style="color:#888;font-size:12px">Your alert: ${money(i.threshold, i.currency)}</div>` : "";
      return `<tr><td style="padding:12px 0;border-bottom:1px solid #eee">
        <div style="font-size:11px;font-weight:700;letter-spacing:.05em;text-transform:uppercase;color:#16a34a">${tag(i)}</div>
        <a href="${safeHref(i.url)}" style="font-weight:600;color:#2563eb;text-decoration:underline">${esc(i.title)} &rarr;</a>
        ${i.vendor ? `<div style="color:#888;font-size:12px">${esc(i.vendor)}</div>` : ""}
        <div style="margin-top:4px;font-size:18px">${was}<strong style="color:#16a34a">${money(i.price, i.currency)}</strong></div>${save}${tgt}${forMods}
        <div style="margin-top:10px"><a href="${safeHref(i.url)}" style="display:inline-block;padding:7px 14px;border-radius:8px;background:#2563eb;color:#ffffff;font-size:13px;font-weight:600;text-decoration:none">View product${i.vendor ? ` at ${esc(i.vendor)}` : ""}</a></div>
      </td></tr>`;
    })
    .join("");
  const html =
    `<div style="font-family:system-ui,sans-serif;max-width:520px">` +
    `<h2 style="margin:0 0 8px">${allRestock ? "Back in stock 📦" : items.every((i) => i.reason === "sale") ? "On sale 🏷️" : `Price ${items.length === 1 ? "alert" : "alerts"} 🎯`}</h2>` +
    `<table style="width:100%;border-collapse:collapse">${rows}</table>` +
    (appUrl ? `<p><a href="${safeHref(appUrl + "/products")}">Open your tracker</a></p>` : "") +
    `<p style="color:#888;font-size:12px">You're getting this because email price alerts are on in Upshift Garage (Settings → Price Alerts).</p></div>`;
  return { subject, text, html };
}

/** Fills in which car + mod each product is for, matched on the normalized URL (mods already bought are left out). */
export async function attachVehicles(items: AlertItem[]): Promise<AlertItem[]> {
  const real = items.filter((i) => i.id !== "test");
  if (real.length === 0) return items;
  const mods = await prisma.modification.findMany({
    where: { link: { not: null } },
    select: { name: true, status: true, link: true, vehicle: { select: { name: true, year: true, make: true, model: true } } },
  }).catch(() => []);
  const byUrl = new Map<string, { vehicle: string; mod: string; status: string }[]>();
  for (const m of mods) {
    if (!m.link || (DONE_STATUSES as readonly string[]).includes(m.status)) continue;
    const v = m.vehicle;
    const entry = { vehicle: v.name || `${v.year} ${v.make} ${v.model}`, mod: m.name, status: m.status };
    const key = normalizeProductUrl(m.link);
    byUrl.set(key, [...(byUrl.get(key) ?? []), entry]);
  }
  return items.map((i) => ({ ...i, forMods: byUrl.get(normalizeProductUrl(i.url)) ?? i.forMods }));
}

export async function sendAlertDigest(items: AlertItem[], settings: PriceAlertSettings) {
  items = await attachVehicles(items);
  const to = await resolveRecipients(settings);
  if (to.length === 0) return { ok: false as const, error: "No recipient email addresses configured" };
  const appUrl = process.env.APP_URL?.trim().replace(/\/+$/, "") || undefined;
  return sendMail({ to: to.join(", "), ...buildAlertEmail(items, appUrl) });
}

export async function sendTestAlert(settings: PriceAlertSettings) {
  return sendAlertDigest(
    [{
      id: "test", title: "Example Coilover Kit (test message)", url: "https://example.com/product",
      vendor: "Example Vendor", price: 849, previousPrice: 999, threshold: 900, reason: "threshold",
      forMods: [{ vehicle: "2002 Honda S2000", mod: "Coilovers", status: "PLANNED" }],
    }],
    settings
  );
}

// ── Background / bulk check ──────────────────────────────────────────────────

const g = globalThis as unknown as { __bvPriceCheckRunning?: boolean };

export interface CheckSummary {
  checked: number;
  failed: number;
  alerts: number;
  emailed: boolean;
  emailError?: string;
  skipped?: "busy";
  /** Products dropped from the tracker because their mod was bought / installed / removed. */
  removed?: number;
}

// ── Auto-removing products that have been bought ─────────────────────────────

const REMOVED_LOG_KEY = "price_removed";

export interface RemovedEntry { title: string; status: string; at: string }

export async function getRemovedLog(): Promise<RemovedEntry[]> {
  const row = await prisma.setting.findUnique({ where: { key: REMOVED_LOG_KEY } }).catch(() => null);
  if (!row) return [];
  try { const v = JSON.parse(row.value); return Array.isArray(v) ? v : []; } catch { return []; }
}

export async function clearRemovedLog(): Promise<void> {
  await prisma.setting.deleteMany({ where: { key: REMOVED_LOG_KEY } }).catch(() => {});
}

/**
 * Deletes tracked products whose linked mod(s) are all Purchased / Installed /
 * Removed. If ANY other mod (e.g. on another car) still wants the same page and
 * isn't done, the product stays. Products with no linked mod (added by hand)
 * are never touched. Returns how many were removed.
 */
export async function pruneBoughtProducts(): Promise<number> {
  const mods = await prisma.modification.findMany({ where: { link: { not: null } }, select: { link: true, status: true } });
  const active = new Set<string>();
  const done = new Map<string, string>(); // normalized url → status
  for (const m of mods) {
    if (!m.link || !/^https?:\/\//i.test(m.link)) continue;
    const n = normalizeProductUrl(m.link);
    if ((DONE_STATUSES as readonly string[]).includes(m.status)) done.set(n, m.status);
    else active.add(n);
  }
  if (done.size === 0) return 0;
  const products = await prisma.trackedProduct.findMany({ select: { id: true, url: true, title: true } });
  const doomed = products.filter((p) => {
    const n = normalizeProductUrl(p.url);
    return done.has(n) && !active.has(n);
  });
  if (doomed.length === 0) return 0;
  await prisma.trackedProduct.deleteMany({ where: { id: { in: doomed.map((p) => p.id) } } });
  const at = new Date().toISOString();
  const entries: RemovedEntry[] = doomed.map((p) => ({ title: p.title || p.url, status: done.get(normalizeProductUrl(p.url))!, at }));
  const log = [...entries, ...(await getRemovedLog())].slice(0, 30);
  const value = JSON.stringify(log);
  await prisma.setting.upsert({ where: { key: REMOVED_LOG_KEY }, update: { value }, create: { key: REMOVED_LOG_KEY, value } });
  return doomed.length;
}

/**
 * Checks every product that's due (or all of them with `force`), then sends
 * ONE digest email for anything that newly crossed an alert. Products are
 * fetched a couple at a time with a short pause — polite to the shops.
 */
export async function runPriceCheck(opts: { force?: boolean; notify?: boolean } = {}): Promise<CheckSummary> {
  if (g.__bvPriceCheckRunning) return { checked: 0, failed: 0, alerts: 0, emailed: false, skipped: "busy" };
  g.__bvPriceCheckRunning = true;
  try {
    const settings = await getPriceAlertSettings();
    const removed = settings.autoRemoveBought ? await pruneBoughtProducts().catch(() => 0) : 0;
    const cutoff = Date.now() - settings.intervalHours * 60 * 60 * 1000;
    const all = await prisma.trackedProduct.findMany({ select: { id: true, lastChecked: true, currentPrice: true, availability: true, evalPrice: true, stockSeen: true, saleSeen: true, priceSource: true, pendingPrice: true } });
    const due = all.filter((p) => opts.force || !p.lastChecked || p.lastChecked.getTime() <= cutoff);

    const alerts: AlertItem[] = [];
    let checked = 0, failed = 0;

    const work = async (p: (typeof due)[number]) => {
      const after = await refreshProduct(p.id).catch(() => null);
      if (!after) { failed++; return; }
      checked++;
      if (after.lastError) {
        // No fresh data this time — never alert (or re-arm) off a stale price
        failed++;
        return;
      }
      const newPrice = after.currentPrice;
      const baseline = (data: Record<string, unknown>) =>
        prisma.trackedProduct.update({ where: { id: p.id }, data }).catch(() => {});

      // Price source changed (see refreshProduct): the old and new numbers aren't comparable — take the new one as
      // the baseline silently. This also covers every product's first check after this fix shipped.
      if (after.priceSource && after.priceSource !== p.priceSource) {
        await baseline({ evalPrice: newPrice, pendingPrice: null, saleSeen: isOnSale(after), stockSeen: stockState(after.availability) ?? undefined });
        return;
      }

      // A big drop (40 %+) is held until the next background check sees the same price again. Real sales last;
      // a glitch (a different variant or element read once, a page mid-update) doesn't — and those were what
      // produced "fake sale" emails.
      const prevEval = p.evalPrice ?? p.currentPrice;
      if (newPrice != null && prevEval != null && newPrice < prevEval * 0.6) {
        const confirmed = p.pendingPrice != null && Math.abs(p.pendingPrice - newPrice) <= Math.max(0.5, newPrice * 0.01);
        if (!confirmed) {
          await baseline({ pendingPrice: newPrice }); // keep evalPrice, so the next check compares from the same point
          return;
        }
      }
      if (p.pendingPrice != null) await baseline({ pendingPrice: null });

      // First time we see a product there's nothing to compare with: baseline from what it was before this check
      const before = {
        price: p.evalPrice ?? p.currentPrice,
        stock: (p.stockSeen as "in" | "out" | null) ?? stockState(p.availability),
        sale: p.saleSeen,
      };
      const { item, rearm } = evaluateAlert(before, after, settings);
      await prisma.trackedProduct
        .update({
          where: { id: p.id },
          data: { evalPrice: after.currentPrice, saleSeen: isOnSale(after), stockSeen: stockState(after.availability) ?? undefined, ...(rearm ? { lastNotifiedPrice: null } : {}) },
        })
        .catch(() => {});
      if (item && opts.notify !== false) alerts.push(item);
    };

    const CONCURRENCY = 2;
    let idx = 0;
    await Promise.all(
      Array.from({ length: Math.min(CONCURRENCY, due.length) }, async () => {
        while (idx < due.length) {
          const p = due[idx++];
          await work(p);
          await new Promise((r) => setTimeout(r, 400));
        }
      })
    );

    let emailed = false;
    let emailError: string | undefined;
    if (alerts.length > 0) {
      if (!(await isSmtpConfigured())) {
        emailError = "Email server isn't set up (Settings → Price Alerts → Email server)";
      } else {
        const res = await sendAlertDigest(alerts, settings);
        if (res.ok) {
          emailed = true;
          const now = new Date();
          await Promise.all(alerts.map((a) =>
            prisma.trackedProduct.update({
              where: { id: a.id },
              // Only a target-price email arms the "don't repeat" memory; restock/drop emails don't
              data: { lastNotifiedAt: now, ...(a.reason === "threshold" || a.targetHit ? { lastNotifiedPrice: a.price } : {}) },
            }).catch(() => {})
          ));
        } else {
          emailError = res.error;
        }
      }
      if (emailError) console.error("[price-tracker] alert email not sent:", emailError);
    }

    return { checked, failed, alerts: alerts.length, emailed, emailError, removed };
  } finally {
    g.__bvPriceCheckRunning = false;
  }
}

// ── Creating a tracked product ───────────────────────────────────────────────

/** Scrape a URL and start tracking it (or return the existing one, matched on the normalized URL). */
export async function trackUrl(url: string): Promise<{ product: Tracked; created: boolean }> {
  const norm = normalizeProductUrl(url);
  const existing = (await prisma.trackedProduct.findMany({ select: { id: true, url: true } }))
    .find((p) => normalizeProductUrl(p.url) === norm);
  if (existing) {
    const product = await prisma.trackedProduct.findUnique({ where: { id: existing.id }, include: PRODUCT_INCLUDE });
    return { product: product!, created: false };
  }

  const scraped = await scrapeProduct(url); // throws on SSRF/validation problems
  const product = await prisma.trackedProduct.create({
    data: {
      url,
      title: scraped.title,
      brand: scraped.brand,
      imageUrl: scraped.imageUrl,
      description: scraped.description,
      currentPrice: scraped.price,
      lowestPrice: scraped.price,
      highestPrice: scraped.price,
      vendor: scraped.vendor,
      availability: scraped.availability,
      sku: scraped.sku,
      lastChecked: new Date(),
      evalPrice: scraped.price,
      stockSeen: stockState(scraped.availability),
      listPrice: scraped.listPrice ?? null,
      priceSource: scraped.priceSource ?? null,
      currency: scraped.currency ?? null,
      // Sale emails are on by default for new products (still needs the global email switch); a sale that's
      // already running when you start tracking isn't "news", so it doesn't count as a new sale
      notifySale: true,
      saleSeen: isOnSale({ currentPrice: scraped.price, listPrice: scraped.listPrice }),
      lastError: scraped.failed
        ? scraped.error ?? "Couldn't load the page"
        : scraped.price == null ? "Couldn't read a price from this page" : null,
      priceHistory: scraped.price ? { create: { price: scraped.price } } : undefined,
    },
    include: PRODUCT_INCLUDE,
  });
  return { product, created: true };
}
