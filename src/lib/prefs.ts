// Extra per-user display preferences (beyond accent/radius/font/color mode,
// which live in ThemeProvider). Stored in this browser's localStorage, and —
// when signed in to a server — also on the account (User.prefs) so they follow
// the person to other devices. Safe to import anywhere: reads are guarded for SSR.

export type UiScale = "compact" | "default" | "large";
export type SidebarWidth = "narrow" | "default" | "wide";
export type DateFormat = "us" | "eu" | "iso";
export type Material = "classic" | "light-frosted" | "dark-frosted" | "clear-crystal";
export type BgMode = "mesh" | "image";
export type Currency = "USD" | "EUR" | "GBP" | "CAD" | "AUD" | "JPY";
/** The blocks on the dashboard, in the order the user arranged them. */
export type DashboardSection = "stats" | "garage" | "activity" | "quick";
export const DASHBOARD_SECTIONS: DashboardSection[] = ["stats", "garage", "activity", "quick"];

export interface Prefs {
  uiScale: UiScale;
  sidebarWidth: SidebarWidth;
  reduceMotion: boolean;
  currency: Currency;
  showCents: boolean;
  dateFormat: DateFormat;
  /** Surface style: the original look, or one of three frosted-glass materials. */
  material: Material;

  // ── Glass tuning (only visible in a frosted material). Percentages are multipliers on each theme's base values. ──
  glassOpacity: number;     // % — how strong the glass tint is (lower = more see-through)
  glassBlur: number;        // % — blur radius
  glassSaturation: number;  // % — colour boost of what shows through
  glassEdge: number;        // % — brightness of the specular border and top/left highlight
  glassShadow: number;      // % — drop-shadow depth
  glassRadius: number;      // px — card corner radius

  // ── Background ──
  bgMode: BgMode;           // the theme's gradient mesh, or the user's own picture
  bgDim: number;            // % — tint laid over the picture (dark veil on dark themes, white veil on light)
  bgBlur: number;           // px — blur applied to the picture itself

  // ── Dashboard layout (Customize on the dashboard) ──
  dashboardOrder: DashboardSection[];
  /** Vehicle ids in the user's order; vehicles not listed keep their default order after these. */
  vehicleOrder: string[];
  /** Size of car photos on the vehicle page, Garage page and dashboard. */
  carPhotoSize: "sm" | "md" | "lg";
}

export const DEFAULT_PREFS: Prefs = {
  uiScale: "default",
  sidebarWidth: "default",
  reduceMotion: false,
  currency: "USD",
  showCents: false,
  dateFormat: "us",
  material: "classic",
  glassOpacity: 100, glassBlur: 100, glassSaturation: 100, glassEdge: 100, glassShadow: 100, glassRadius: 24,
  bgMode: "mesh", bgDim: 30, bgBlur: 0,
  dashboardOrder: DASHBOARD_SECTIONS, vehicleOrder: [], carPhotoSize: "md",
};

/** Allowed range for each numeric glass/background preference (also enforced server-side via sanitizePrefs). */
export const GLASS_LIMITS = {
  glassOpacity:    { min: 30, max: 220, unit: "%" },
  glassBlur:       { min: 0,  max: 250, unit: "%" },
  glassSaturation: { min: 0,  max: 220, unit: "%" },
  glassEdge:       { min: 0,  max: 250, unit: "%" },
  glassShadow:     { min: 0,  max: 250, unit: "%" },
  glassRadius:     { min: 6,  max: 44,  unit: "px" },
  bgDim:           { min: 0,  max: 85,  unit: "%" },
  bgBlur:          { min: 0,  max: 40,  unit: "px" },
} as const;
export type GlassKey = keyof typeof GLASS_LIMITS;
export const GLASS_KEYS = Object.keys(GLASS_LIMITS) as GlassKey[];

export const MATERIALS: { id: Material; label: string; hint: string; swatch: string; scheme: "light" | "dark" | "user" }[] = [
  { id: "classic",       label: "Classic",       hint: "Your current look — solid surfaces", swatch: "linear-gradient(135deg,#1b2333,#0a0e17)", scheme: "user" },
  { id: "light-frosted", label: "Light Frosted", hint: "Airy white translucent glass",       swatch: "linear-gradient(135deg,#ffd1ea,#b9d7ff 55%,#c9f5dc)", scheme: "light" },
  { id: "dark-frosted",  label: "Dark Frosted",  hint: "Smoked obsidian glass",              swatch: "linear-gradient(135deg,#7c3aed,#ec4899 50%,#0ea5e9)", scheme: "dark" },
  { id: "clear-crystal", label: "Clear Crystal", hint: "Near-transparent, sharp reflections", swatch: "linear-gradient(135deg,#ff3d81,#ffb300 45%,#00d4ff)", scheme: "dark" },
];

export const UI_SCALES: { id: UiScale; label: string; fontSize: string }[] = [
  { id: "compact", label: "Compact", fontSize: "93.75%" },
  { id: "default", label: "Default", fontSize: "100%" },
  { id: "large",   label: "Large",   fontSize: "109.375%" },
];
export const SIDEBAR_WIDTHS: { id: SidebarWidth; label: string; px: number }[] = [
  { id: "narrow",  label: "Narrow",  px: 208 },
  { id: "default", label: "Default", px: 240 },
  { id: "wide",    label: "Wide",    px: 280 },
];
export const CURRENCIES: { id: Currency; label: string }[] = [
  { id: "USD", label: "US Dollar ($)" },
  { id: "EUR", label: "Euro (€)" },
  { id: "GBP", label: "British Pound (£)" },
  { id: "CAD", label: "Canadian Dollar (CA$)" },
  { id: "AUD", label: "Australian Dollar (A$)" },
  { id: "JPY", label: "Japanese Yen (¥)" },
];
export const DATE_FORMATS: { id: DateFormat; label: string; example: string }[] = [
  { id: "us",  label: "US",   example: "Nov 13, 2026" },
  { id: "eu",  label: "EU",   example: "13 Nov 2026" },
  { id: "iso", label: "ISO",  example: "2026-11-13" },
];

const KEY = "bv-prefs";

/** Validates untrusted input (localStorage, or the server) down to known-good values. */
export function sanitizePrefs(input: unknown): Partial<Prefs> {
  const o = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  const out: Partial<Prefs> = {};
  if (UI_SCALES.some((x) => x.id === o.uiScale)) out.uiScale = o.uiScale as UiScale;
  if (SIDEBAR_WIDTHS.some((x) => x.id === o.sidebarWidth)) out.sidebarWidth = o.sidebarWidth as SidebarWidth;
  if (typeof o.reduceMotion === "boolean") out.reduceMotion = o.reduceMotion;
  if (CURRENCIES.some((x) => x.id === o.currency)) out.currency = o.currency as Currency;
  if (typeof o.showCents === "boolean") out.showCents = o.showCents;
  if (DATE_FORMATS.some((x) => x.id === o.dateFormat)) out.dateFormat = o.dateFormat as DateFormat;
  if (MATERIALS.some((x) => x.id === o.material)) out.material = o.material as Material;
  if (o.bgMode === "mesh" || o.bgMode === "image") out.bgMode = o.bgMode;
  if (Array.isArray(o.dashboardOrder)) {
    // Known ids only, each once; any missing section is put back at the end so nothing can disappear.
    const seen = Array.from(new Set(o.dashboardOrder.filter((x): x is DashboardSection => DASHBOARD_SECTIONS.includes(x as DashboardSection))));
    out.dashboardOrder = [...seen, ...DASHBOARD_SECTIONS.filter((x) => !seen.includes(x))];
  }
  if (o.carPhotoSize === "sm" || o.carPhotoSize === "md" || o.carPhotoSize === "lg") out.carPhotoSize = o.carPhotoSize;
  if (Array.isArray(o.vehicleOrder)) {
    out.vehicleOrder = Array.from(new Set(o.vehicleOrder.filter((x): x is string => typeof x === "string" && /^[A-Za-z0-9_-]{1,64}$/.test(x)))).slice(0, 500);
  }
  for (const k of GLASS_KEYS) {
    const v = o[k];
    if (typeof v === "number" && Number.isFinite(v)) {
      out[k] = Math.round(Math.min(GLASS_LIMITS[k].max, Math.max(GLASS_LIMITS[k].min, v)));
    }
  }
  return out;
}

let cached: Prefs | null = null;

export function getPrefs(): Prefs {
  if (typeof window === "undefined") return DEFAULT_PREFS;
  if (cached) return cached;
  try {
    const raw = localStorage.getItem(KEY);
    cached = { ...DEFAULT_PREFS, ...(raw ? sanitizePrefs(JSON.parse(raw)) : {}) };
  } catch {
    cached = { ...DEFAULT_PREFS };
  }
  return cached;
}

export function applyPrefs(prefs: Prefs) {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  root.style.fontSize = UI_SCALES.find((s) => s.id === prefs.uiScale)?.fontSize ?? "100%";
  root.style.setProperty("--sidebar-width", `${SIDEBAR_WIDTHS.find((s) => s.id === prefs.sidebarWidth)?.px ?? 240}px`);
  root.classList.toggle("reduce-motion", prefs.reduceMotion);
  if (prefs.material === "classic") root.removeAttribute("data-material");
  else root.setAttribute("data-material", prefs.material);
  applyGlassVars(prefs);
  syncSchemeClass(prefs);
}

/** Pushes the glass-tuning numbers and the background picture into CSS custom properties. */
export function applyGlassVars(prefs: Prefs) {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  const set = (k: string, v: string) => root.style.setProperty(k, v);
  set("--g-k-opacity", String(prefs.glassOpacity / 100));
  set("--g-k-blur", String(prefs.glassBlur / 100));
  set("--g-k-sat", String(prefs.glassSaturation / 100));
  set("--g-k-edge", String(prefs.glassEdge / 100));
  set("--g-k-shadow", String(prefs.glassShadow / 100));
  set("--g-r-card", `${prefs.glassRadius}px`);
  set("--g-bg-dim", String(prefs.bgDim / 100));
  set("--g-bg-blur", `${prefs.bgBlur}px`);

  const img = prefs.material !== "classic" && prefs.bgMode === "image" ? getBackgroundImage() : null;
  if (img) {
    root.setAttribute("data-bg", "image");
    set("--g-bg-image", `url("${img}")`);
  } else {
    root.removeAttribute("data-bg");
    root.style.removeProperty("--g-bg-image");
  }
}

// ── The user's own background picture ─────────────────────────────────────────
// Kept in THIS browser's localStorage only (never uploaded): it's large, and the
// mere preferences (mode / tint / blur) are what follow the account. It's a data
// URL so the inline first-paint script in layout.tsx can apply it with no flash.
const BG_KEY = "bv-bg-image";
// Only the formats our own encoder produces — nothing that could carry markup or break out of url("…").
const SAFE_BG = /^data:image\/(jpeg|webp|png);base64,[A-Za-z0-9+/=]+$/;

export function getBackgroundImage(): string | null {
  if (typeof window === "undefined") return null;
  try {
    const v = localStorage.getItem(BG_KEY);
    return v && SAFE_BG.test(v) ? v : null;
  } catch { return null; }
}

/** Saves (or clears) the picture. Returns false if the browser refused (storage quota). */
export function setBackgroundImage(dataUrl: string | null): boolean {
  try {
    if (dataUrl === null) localStorage.removeItem(BG_KEY);
    else {
      if (!SAFE_BG.test(dataUrl)) return false;
      localStorage.setItem(BG_KEY, dataUrl);
    }
  } catch { return false; }
  applyGlassVars(getPrefs());
  notify();
  return true;
}

/**
 * Light/dark is normally the user's own "Color mode" choice. A frosted material
 * dictates its own scheme (Light Frosted is light; the other two are dark), and the
 * user's saved choice is restored when they go back to Classic.
 */
export function syncSchemeClass(prefs: Prefs = getPrefs()) {
  if (typeof document === "undefined") return;
  const m = MATERIALS.find((x) => x.id === prefs.material);
  let saved = "dark";
  try { saved = localStorage.getItem("bv-scheme") ?? "dark"; } catch { /* ignore */ }
  const light = m && m.scheme !== "user" ? m.scheme === "light" : saved === "light";
  document.documentElement.classList.toggle("light", light);
}

const EVENT = "bv-prefs-changed";
/** Subscribe to preference changes (used by the usePrefs() hook in src/hooks/use-prefs.ts). */
export function subscribePrefs(cb: () => void): () => void {
  window.addEventListener(EVENT, cb);
  return () => window.removeEventListener(EVENT, cb);
}
const notify = () => { if (typeof window !== "undefined") window.dispatchEvent(new Event(EVENT)); };

/** Merge a change in, persist locally, apply it, and (best effort) save to the account. */
// Dragging a slider fires dozens of changes a second — apply them instantly but send to the
// account once, shortly after the last one (merging everything changed in between).
let pendingRemote: Partial<Prefs> = {};
let remoteTimer: ReturnType<typeof setTimeout> | undefined;
function queueRemoteSave(partial: Partial<Prefs>) {
  pendingRemote = { ...pendingRemote, ...partial };
  if (remoteTimer) clearTimeout(remoteTimer);
  remoteTimer = setTimeout(() => {
    const body = pendingRemote;
    pendingRemote = {};
    // No-op (401, swallowed) in local mode / when signed out — same as the theme sync.
    fetch("/api/user/theme", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ prefs: body }),
    }).catch(() => {});
  }, 500);
}

export function setPrefs(partial: Partial<Prefs>) {
  const clean = sanitizePrefs(partial);
  const next = { ...getPrefs(), ...clean };
  cached = next;
  try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* private mode etc. */ }
  applyPrefs(next);
  notify();
  queueRemoteSave(clean);
  return next;
}

/** Called by ThemeProvider with the account's saved prefs (server mode). */
export function loadServerPrefs(server: unknown) {
  const merged = { ...getPrefs(), ...sanitizePrefs(server) };
  cached = merged;
  try { localStorage.setItem(KEY, JSON.stringify(merged)); } catch { /* ignore */ }
  applyPrefs(merged);
  notify();
}
