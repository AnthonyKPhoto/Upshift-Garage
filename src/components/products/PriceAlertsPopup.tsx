"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { BellRing, ChevronDown, ChevronUp, ExternalLink, Package, Tag, Target, X, Car } from "lucide-react";
import { cn, formatPrice } from "@/lib/utils";

// The corner pop-up when tracked parts are at their target price or on sale (web and desktop app alike).
// Replaces a one-line toast that, with several deals, just ran the product names together. Each deal is its own
// row: photo, name, shop, price with the crossed-out one, what kind of deal it is (on sale −29 % / target hit),
// and which car it's for. It shows only deals you haven't dismissed yet — so it reappears when there's something new.

interface Deal {
  id: string; title: string; url: string; imageUrl: string | null; vendor: string | null; currency: string | null;
  price: number; was: number | null; saved: number | null; percentOff: number | null; target: number | null;
  targetHit: boolean; onSale: boolean; forMods: { vehicle: string; mod: string }[];
}

const SEEN_KEY = "bv-deals-seen"; // id → price we last showed; a deal is "new" if it's not there or got cheaper
const COLLAPSED_ROWS = 3;

function readSeen(): Record<string, number> {
  try { return JSON.parse(localStorage.getItem(SEEN_KEY) || "{}") || {}; } catch { return {}; }
}

export function PriceAlertsPopup() {
  const pathname = usePathname();
  const [deals, setDeals] = useState<Deal[]>([]);
  const [open, setOpen] = useState(false);
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    // Not over the sign-in / setup screens, and not on the tracker itself (it shows the same thing).
    if (/^\/(login|change-password|forgot-password|reset-password|products)/.test(pathname)) return;
    let cancelled = false;
    const t = setTimeout(() => {
      fetch("/api/products/alerts").then((r) => (r.ok ? r.json() : [])).then((all: Deal[]) => {
        if (cancelled || !Array.isArray(all)) return;
        const seen = readSeen();
        const fresh = all.filter((d) => seen[d.id] == null || d.price < seen[d.id] - 0.005);
        if (fresh.length === 0) return;
        setDeals(all.sort((a, b) => Number(fresh.includes(b)) - Number(fresh.includes(a))));
        setOpen(true);
      }).catch(() => {});
    }, 1500); // let the page settle first
    return () => { cancelled = true; clearTimeout(t); };
    // Once per page load is enough; the route is only checked when the app is first opened.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const dismiss = () => {
    try {
      const seen = readSeen();
      for (const d of deals) seen[d.id] = d.price;
      localStorage.setItem(SEEN_KEY, JSON.stringify(seen));
    } catch { /* private mode */ }
    setOpen(false);
  };

  if (!open || deals.length === 0) return null;

  const sales = deals.filter((d) => d.onSale).length;
  const targets = deals.filter((d) => d.targetHit).length;
  const shown = expanded ? deals : deals.slice(0, COLLAPSED_ROWS);
  const summary = [sales && `${sales} on sale`, targets && `${targets} at your target`].filter(Boolean).join(" · ");

  return (
    <section
      role="region" aria-label="Price alerts" aria-live="polite" data-solid-popup
      className="fixed z-[90] bottom-20 md:bottom-5 right-3 md:right-5 left-3 md:left-auto md:w-[400px] rounded-2xl border border-border bg-popover shadow-2xl shadow-black/40 overflow-hidden animate-in fade-in slide-in-from-bottom-4 duration-300"
    >
      {/* Header */}
      <div className="flex items-center gap-3 px-4 py-3 border-b border-border/60">
        <div className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-green-500/15 text-green-400">
          <BellRing className="w-4 h-4" />
          <span className="absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-green-500 text-[10px] font-bold leading-[18px] text-center text-white tabular-nums">
            {deals.length}
          </span>
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold leading-tight">{deals.length === 1 ? "A tracked part is a deal right now" : `${deals.length} deals on your tracked parts`}</p>
          <p className="text-xs text-muted-foreground mt-0.5">{summary}</p>
        </div>
        <button onClick={dismiss} className="shrink-0 rounded-lg p-1.5 text-muted-foreground hover:text-foreground hover:bg-secondary" aria-label="Dismiss price alerts">
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* One row per deal */}
      <ul className={cn("divide-y divide-border/50", expanded && "max-h-[55vh] overflow-y-auto")}>
        {shown.map((d) => (
          <li key={d.id}>
            <a href={d.url} target="_blank" rel="noopener noreferrer"
              className="group flex gap-3 px-4 py-3 hover:bg-secondary/40 transition-colors focus:outline-none focus-visible:bg-secondary/60">
              <div className="h-14 w-14 shrink-0 overflow-hidden rounded-lg bg-secondary ring-1 ring-border/60 flex items-center justify-center">
                {d.imageUrl
                  // eslint-disable-next-line @next/next/no-img-element
                  ? <img src={d.imageUrl} alt="" className="h-full w-full object-cover" referrerPolicy="no-referrer" onError={(e) => { e.currentTarget.style.display = "none"; }} />
                  : <Package className="w-5 h-5 text-muted-foreground/40" />}
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-1.5 mb-1">
                  {d.onSale && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-rose-500/15 border border-rose-500/30 px-1.5 py-px text-[10px] font-bold uppercase tracking-wide text-rose-400">
                      <Tag className="w-2.5 h-2.5" /> On sale{d.percentOff ? ` −${d.percentOff}%` : ""}
                    </span>
                  )}
                  {d.targetHit && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-green-500/15 border border-green-500/30 px-1.5 py-px text-[10px] font-bold uppercase tracking-wide text-green-400">
                      <Target className="w-2.5 h-2.5" /> Target hit
                    </span>
                  )}
                  {d.vendor && <span className="ml-auto max-w-[45%] truncate text-[11px] text-muted-foreground">{d.vendor}</span>}
                </div>
                <p className="text-sm font-medium leading-snug line-clamp-2 group-hover:text-theme group-hover:underline underline-offset-2">{d.title}</p>
                <div className="mt-1 flex flex-wrap items-baseline gap-x-2 gap-y-0.5 tabular-nums whitespace-nowrap">
                  <span className="text-base font-bold text-green-400">{formatPrice(d.price, d.currency)}</span>
                  {d.was != null && <span className="text-xs text-muted-foreground line-through">{formatPrice(d.was, d.currency)}</span>}
                  {d.saved != null && d.saved > 0 && <span className="text-xs font-semibold text-green-400">save {formatPrice(d.saved, d.currency)}</span>}
                  {!d.onSale && d.target != null && <span className="text-xs text-muted-foreground">target {formatPrice(d.target, d.currency)}</span>}
                </div>
                {d.forMods[0] && (
                  <p className="mt-0.5 flex items-center gap-1 text-xs text-muted-foreground min-w-0" title={d.forMods.map((m) => `${m.vehicle} — ${m.mod}`).join("\n")}>
                    <Car className="w-3 h-3 shrink-0" />
                    <span className="font-medium text-foreground/80 shrink-0">{d.forMods[0].vehicle}</span>
                    <span className="truncate">— {d.forMods[0].mod}</span>
                    {d.forMods.length > 1 && <span className="shrink-0">+{d.forMods.length - 1}</span>}
                  </p>
                )}
              </div>
              <ExternalLink className="w-3.5 h-3.5 shrink-0 mt-1 text-muted-foreground/50 group-hover:text-theme" aria-hidden />
            </a>
          </li>
        ))}
      </ul>

      {/* Footer */}
      <div className="flex items-center gap-2 px-4 py-2.5 border-t border-border/60">
        {deals.length > COLLAPSED_ROWS && (
          <button onClick={() => setExpanded((e) => !e)} className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground">
            {expanded ? <><ChevronUp className="w-3.5 h-3.5" /> Show fewer</> : <><ChevronDown className="w-3.5 h-3.5" /> {deals.length - COLLAPSED_ROWS} more</>}
          </button>
        )}
        <Link href="/products" onClick={dismiss}
          className="ml-auto inline-flex items-center gap-1.5 rounded-lg bg-theme px-3 py-1.5 text-xs font-semibold text-white hover:brightness-110">
          Open tracker
        </Link>
      </div>
    </section>
  );
}
