import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { isOnSale } from "@/lib/price-tracker";
import { isSanePrice } from "@/lib/price-sanity";
import { normalizeProductUrl, DONE_STATUSES } from "@/lib/product-links";

export const dynamic = "force-dynamic";

// GET → the deals to show in the corner pop-up (src/components/products/PriceAlertsPopup.tsx): every tracked product
// that is at/below its target price or on sale right now, with what the card needs to tell them apart — photo, shop,
// currency, the "was" price, how much is saved, and which car + mod it's for. Biggest saving first.
export async function GET() {
  const [products, mods] = await Promise.all([
    prisma.trackedProduct.findMany({
      where: { currentPrice: { not: null } },
      select: {
        id: true, title: true, url: true, imageUrl: true, vendor: true, currency: true,
        currentPrice: true, alertThreshold: true, listPrice: true, previousPrice: true, lastChecked: true,
      },
    }),
    prisma.modification.findMany({
      where: { link: { not: null } },
      select: { name: true, status: true, link: true, vehicle: { select: { name: true, year: true, make: true, model: true } } },
    }),
  ]);

  const forUrl = new Map<string, { vehicle: string; mod: string }[]>();
  for (const m of mods) {
    if (!m.link || (DONE_STATUSES as readonly string[]).includes(m.status)) continue;
    const v = m.vehicle;
    const key = normalizeProductUrl(m.link);
    forUrl.set(key, [...(forUrl.get(key) ?? []), { vehicle: v.name || `${v.year} ${v.make} ${v.model}`, mod: m.name }]);
  }

  const deals = products.flatMap((p) => {
    const price = p.currentPrice!;
    if (!isSanePrice(price)) return [];
    const targetHit = p.alertThreshold != null && isSanePrice(p.alertThreshold) && price <= p.alertThreshold;
    const onSale = isOnSale(p);
    if (!targetHit && !onSale) return [];
    // What it's measured against: the shop's crossed-out price for a sale, otherwise the user's target.
    const was = onSale ? p.listPrice! : null;
    const saved = was != null ? was - price : null;
    return [{
      id: p.id, title: p.title, url: p.url, imageUrl: p.imageUrl, vendor: p.vendor, currency: p.currency,
      price, was, saved,
      percentOff: was ? Math.round((saved! / was) * 100) : null,
      target: p.alertThreshold,
      targetHit, onSale,
      forMods: forUrl.get(normalizeProductUrl(p.url)) ?? [],
      checkedAt: p.lastChecked,
    }];
  });

  deals.sort((a, b) => (b.percentOff ?? 0) - (a.percentOff ?? 0) || Number(b.targetHit) - Number(a.targetHit));
  return NextResponse.json(deals);
}
