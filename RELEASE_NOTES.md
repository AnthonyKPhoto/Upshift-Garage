## Upshift Garage v1.23.0

### ✨ Better price-alert pop-up
- The pop-up in the corner (website and desktop app) now shows **each deal on its own row**: the part's photo and name, the shop, the price with the old price crossed out and how much you save, an **On sale −29%** or **Target hit** badge, and which of your cars it's for.
- The header tells you at a glance how many deals there are ("3 on sale · 2 at your target"). Click a row to open the product, or **Open tracker** to see them all.
- It includes sales as well as target prices, and once you close it, it only comes back when there's a new or cheaper deal.

## v1.22.2

### 🐛 Fixes
- **Journal dates, properly this time** — with a larger interface size or browser zoom the day number still ran into the timeline dot. The date, dot and line now scale together at every size.

## v1.22.1

### 🐛 Fixes
- **Journal dates are readable again** — the timeline dot no longer covers the day number (a "20" could look like "10"). The date now sits in its own column next to the timeline.

## v1.22.0

### ✨ New
- **Choose your car photo size** — Small, Medium or Large, for the photo on each car's page, the Garage page and the dashboard. Use the **S · M · L** switch on the Garage page or a car's page, or **Settings → General**. It's saved to your account.
- **Easier-to-spot links** — in a car's **Links** tab, every saved link now looks like a link: coloured and underlined, shows which site it goes to, and has an **Open** button. Click anywhere on the row to open it.

## v1.21.2

### 🐛 Fixes
- **Correct prices on smaller shops.** On shops that don't publish structured price data, the tracker could read a price from a "customers also purchased" box (usrallyteam.com showed $35 instead of $269) or mistake a discount badge for the price (dmc-tuning.de showed €29 instead of €499). It now reads the product's own price box, ignores recommendation boxes and discount badges, and recognises the crossed-out "was" price.
- **Shop currencies.** Products from shops that price in euros (or pounds, etc.) are now shown and emailed in that currency.
- These products correct themselves on their next check without sending alerts. **Check the targets on products that showed wrong prices** — a target set as "10 % below" a wrong price will be off.

## v1.21.1

### 🐛 Fixes
- **No more alerts for a $0.00 price or nonsense targets.** Some shop pages made the tracker read a $0 placeholder or a long product/barcode number as the price, which then produced "target reached" emails with silly numbers. Prices are now only accepted between $0.01 and $1,000,000, and only from text that actually looks like a price. Any impossible prices or targets already saved are cleared automatically when the update starts — **re-set the target on any product whose alert disappears.**

## v1.21.0

### ✨ New
- **Arrange your dashboard** — click **Customize** on the dashboard, then drag the sections (Totals, My Garage, Recent Activity, Quick Access) and your cars into the order you like. It's saved to your account, so it's the same on every device. **Reset layout** puts it back.
- **Clearer alert emails** — product names are now obvious links, with a **View product** button.

### 🐛 Fixes
- **No more fake price drops.** When a shop sells several versions of a part (a single vs a pair, different sizes), the tracker could switch between their prices and report a "drop" that never happened. It now follows the version you linked (or the one the shop shows by default), reads Shopify stores' own price data directly, and double-checks any very large drop on the next check before emailing you. Your tracked products quietly reset their low/high figures on their first check after updating.
- **Stay signed in.** Opening the app from a link (like the one in an alert email) no longer sends you to the login page, and you now stay signed in for 30 days from your last visit.

## v1.20.2

### 🐛 Fixes (frosted themes)
- The **More** menu on a vehicle page (Journal, Links, Files, Dyno, Logs): highlights stay inside the menu's rounded corners, the menu is easier to read, and the hover highlight is visible in Light Frosted too.
- The new **S · M · L** photo-size switch now matches the glass look of the controls next to it.

## v1.20.1

### 🐛 Fixes
- In the frosted themes, the **More** menu on a vehicle page (Journal, Links, Files, Dyno, Logs) no longer shows its highlight boxes sticking out past the menu. The same fix stops menu rows and plain buttons elsewhere from showing a permanent tinted box — they now only highlight when you hover them.

## v1.20.0

### ✨ New
- **Small / Medium / Large product photos on your mods** — on a vehicle's Mods tab, use the new **S · M · L** switch next to the view button. Works in every view (list, compact, kanban, timeline, gallery) and is remembered on that browser. Click any mod photo to see it full size.

Also includes the 1.19.0 security update (below).

## v1.19.0 — security update

This release fixes the issues found in an external security review. **Please update.**

### 🔒 Security
- **Desktop app / local mode:** a website you visit can no longer send requests to the app's local server (it could previously trigger actions such as "wipe" in the background). The desktop app also checks which page sends each sensitive request and now runs sandboxed.
- **Sessions can be revoked:** changing your password signs out your other devices, and *Settings → Account* has a new **Sign out everywhere** button. Role changes also end that user's sessions.
- **Changing your password now asks for your current one.**
- **Full data export (transfer pack) is admin-only** on servers.
- **Fresh servers:** creating the first admin needs a one-time setup code from the server log (`docker logs buildverse`), and the container won't start without `AUTH_SESSION_SECRET` — so a server can't end up open by accident.
- Tighter sign-in rate limiting, zip-import limits, file-path checks, a stricter link-scraper filter (IPv6), and new security headers.

### 🐛 Fixes
- Downloaded files keep their real names (no more `Brake%20pads.pdf`).
- The welcome screen no longer shows through to the dashboard in the frosted themes, and it no longer appears when you sign in on a new browser to a garage that already has cars.

### Upgrading
- **Docker:** use *Settings → Access & Sync → Server updates → Update now*, or `docker compose pull && docker compose up -d`. Your `.env` must contain `AUTH_SESSION_SECRET` (it already does if you can sign in today). Behind a reverse proxy or Cloudflare Tunnel, optionally add `TRUST_PROXY_HOPS=1` to `.env` for per-address sign-in limits.
- **Desktop:** Windows / Linux auto-update; macOS: `brew upgrade --cask upshift-garage`.
- Everyone signed in stays signed in.
