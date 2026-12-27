# Changelog

All notable changes to **Upshift Garage** (formerly BuildVerse). Full release notes, with downloads, are on the
[Releases page](../../releases). Versions follow [semantic versioning](https://semver.org).

## [1.23.0] — 2026-12-27

### Changed
- **Price-alert pop-up redesigned** (web and desktop): the corner toast that listed several deals as one run-on line of names is now a
  card (`src/components/products/PriceAlertsPopup.tsx`) with one row per deal — photo, name, shop, price in the shop's currency with the
  crossed-out price and the amount saved, "On sale −29 %" / "Target hit" badges, and which car + mod it's for. Header counts deals
  ("3 on sale · 2 at your target"); three rows by default with "N more"; each row opens the product; "Open tracker" button.
  It now includes sales as well as target hits, and only reappears when something is new or cheaper (dismissed deals are remembered per
  browser, `localStorage["bv-deals-seen"]`). `GET /api/products/alerts` returns the richer, sorted data.

## [1.22.2] — 2026-12-21

### Fixed
- Journal timeline, again: 1.22.1 positioned the date column in rem but the dot and line in px, so with a larger Interface size or
  browser zoom the date slid into the dot ("25●"). All three are now in rem and scale together; measured at Compact / Default / Large
  and 125–150 % zoom (10–17 px gap between day and dot, dot exactly on the line).

## [1.22.1] — 2026-12-21

### Fixed
- **Journal (build log) dates were hard to read:** the day number sat under the timeline dot, which covered its first digit ("20" read as
  "●0" or "10"). The timeline now has three columns — date, then the line and dot, then the entry — with a bolder day number.

## [1.22.0] — 2026-12-20

### Added
- **Car photo size** — Small / Medium / Large car photos, saved to your account (`Prefs.carPhotoSize`, `src/lib/car-photo-size.ts`).
  Applies to the photo at the top of a vehicle's page, the Garage page cards and the dashboard cards. Change it with the S·M·L switch on
  the Garage page or a vehicle's page, or in Settings → General → Appearance. Medium is the previous look.

### Changed
- **Links tab:** each saved link now clearly reads as a link — accent-coloured underlined title, the site it goes to, an icon tile, an
  always-visible **Open** button, and the whole row opens it (new tab). Edit/delete stay visible on touch screens.

## [1.21.2] — 2026-12-10

### Fixed
- **Wrong prices on shops without structured data.** The fallback took the first element whose class contained "price": on
  usrallyteam.com (Zen Cart) that's a tile in the "Customers also purchased" box ($250, $85, $35… instead of $269), and on
  dmc-tuning.de the price box text "699€29%499€" was read as €29 (the "29%" badge). New `src/lib/page-price.ts`: candidates are
  elements whose own text is exactly one money amount (sign before or after, US and EU number formats, never glued to "%");
  recommendation/related/also-purchased/sidebar/header/footer/nav/cart areas are skipped; crossed-out / was / old / compare
  amounts become the list price; the rest are scored by sitting in a price box, near the product title and appearing twice; and
  two amounts next to a matching "NN %" badge are read as was → now (699 → 499 at 29 %). Checked against both real pages.
- **Currencies:** each product now records its shop's currency (JSON-LD `priceCurrency`, price meta tags, Shopify's active
  currency, or the sign next to the amount) and is shown and emailed in it (€499, not $499). Budget comparisons on mods are only
  shown when the currencies match.
- When a product's price source changes, an alert target that the corrected price already meets counts as already notified, so
  the switch-over itself never sends a "target reached" email.

## [1.21.1] — 2026-12-07

### Fixed
- **"Target reached" emails for a $0.00 price, and absurd targets (e.g. $8,698,735,706,379).** The page-text price reader took the
  first number in the text (so a barcode / product id could become the price, and a "% below current" target was then computed from
  it), and a `$0.00` placeholder could be kept as the price. Now `src/lib/price-sanity.ts`: prices must be $0.01–$1,000,000, the reader
  prefers an amount next to a currency sign and accepts a bare number only when the whole text is a price; the scraper, refresh,
  bulk alerts and per-product targets all enforce the range; `evaluateAlert` never fires on an impossible price or target.
- On startup, impossible prices/targets already stored (and their price-history points) are cleared; the next check re-reads prices.

## [1.21.0] — 2026-12-06

### Fixed
- **False "price dropped / target reached" alerts.** When a product page lists several versions of a part (single vs pair,
  sizes), the scraper used the *cheapest* version's price, so the tracked price could jump between versions — e.g. $599 → $200.
  It now uses the version the link points at (`?variant=`), otherwise the page's default, and ignores range-only AggregateOffers.
  Shopify stores are read from their product JSON (`<product>.js`: exact variant price and compare-at price).
  Safety nets: each price records where it came from (`priceSource`); when that changes (including the first check after this
  update) the low/high/alert baseline is reset silently instead of being reported as a drop; and a drop of 40 %+ must be seen
  on two background checks in a row (`pendingPrice`) before it's emailed or counted as the lowest price.
- **Being signed out:** the session cookie was `SameSite=Strict`, which browsers drop when you arrive from another site (e.g. the
  "Open your tracker" link in an alert email) — that looked like a sign-out. Now `Lax`, and sessions are rolling: 30 days,
  renewed once a day while you use the app.

### Added
- **Rearrange the dashboard** — *Customize* on the dashboard: drag the sections (Totals, My Garage, Recent Activity, Quick Access)
  and the car cards into any order. Saved to your account (`dashboardOrder`, `vehicleOrder` prefs), so it follows you to other
  devices; *Reset layout* restores the default.
- Price-alert emails: the product name is now a blue, underlined link, plus a "View product" button.

## [1.20.2] — 2026-11-22

### Fixed
- Frosted themes, More menu (Journal / Links / Files / Dyno / Logs): row highlights now follow the menu's rounded corners (14px rows
  inside 20px menus, also for dropdown lists); hover is the soft veil only (no glass edge-shine); popup menus and dropdown lists are
  near-solid so text behind them doesn't show through; Light Frosted hover is a visible soft dark tint.
- The mod photo-size switch (S / M / L) is styled like the selects beside it, so it gets the glass material and pill shape; the
  view-mode button matches their height.

## [1.20.1] — 2026-11-22

### Fixed
- Frosted themes: the vehicle page's **More** menu (Journal, Links, Files, Dyno, Logs) drew every row as a bordered glass tile
  whose square corners stuck out past the rounded menu. Root cause, app-wide: the glass rule for `bg-secondary`/`bg-muted` matched
  any class *containing* that text, so hover-only classes (`hover:bg-secondary/60`, 44 places) were tinted all the time. The rule now
  matches the class itself, and hover/focus variants get the tint only while hovered/focused. The menu rows are also inset and rounded.

## [1.20.0] — 2026-11-22

### Added
- **Photo size for mods** — an S / M / L switch next to the view toggle on a vehicle's Mods tab (remembered per browser). Applies to
  every view: list cards (56 → 96 → 160 px), compact rows (none → small → medium thumbnail), kanban cards (none → photo strip),
  timeline, and the gallery's columns. Clicking a mod's photo opens it full size.

## [1.19.0] — 2026-11-22

Fixes from an external security review (static review of v1.18.1; IDs refer to that report).

### Security
- **SEC-01** Local/desktop mode (no login): the server only answers requests addressed to localhost/127.0.0.1/[::1] (defeats DNS
  rebinding) and rejects state-changing requests that are cross-site (`Sec-Fetch-Site`) or carry a foreign `Origin` — a web page
  can no longer blind-POST to `127.0.0.1:3456/api/wipe`. `ALLOW_NO_AUTH=1` lifts only the host check.
- **SEC-02** `GET /api/export-zip` is admin-only (it was available to any signed-in member).
- **SEC-03** The Docker container refuses to start without `AUTH_SESSION_SECRET` unless `ALLOW_NO_AUTH=1`; secrets under 32 characters warn.
- **SEC-06** Sessions can be revoked: `User.sessionVersion` is carried in the token and checked against the database. Password change,
  password reset, role change and an admin-set password bump it; new **Sign out everywhere** button (Settings → Account).
- **SEC-07** Changing your password requires the current one (not for the forced first change of a temp password).
- **SEC-08** Login/reset rate limits: client address comes from `X-Forwarded-For` only with `TRUST_PROXY_HOPS` set (default 0); no more
  shared "unknown" bucket; per-username limits always apply.
- **SEC-09** Electron: every IPC handler checks the sending frame's origin; backup/transfer channels are local-only; `prefs:set` takes only
  known keys; the window runs with `sandbox: true`.
- **SEC-10** Zip import: Content-Length checked before the body is read (512 MB cap), one import at a time, zip-bomb checks (total size, ratio).
- **SEC-12** First-run setup needs a one-time code printed to the server log.
- **SEC-13** File/tune-log paths go through `safeJoin()` and can't leave the files folder.
- **SEC-14** Changing the LubeLogger URL clears the stored credentials.
- **SEC-16** "Refresh all" products has a 5-minute cooldown.
- **SEC-17** Content-Security-Policy added in report-only mode.
- **SEC-18** `COOKIE_SECURE=false` for plain-http LAN installs; all session cookies come from one helper.
- **SEC-19** Scraper SSRF guard resolves IPv4 and IPv6 and blocks NAT64, 6to4, Teredo, benchmark/test ranges via `net.BlockList`.
- Dependencies: zod 4, nodemailer 10; `uuid` removed (`crypto.randomUUID`).

### Fixed
- **BUG-01** Downloads keep their real file name (RFC 5987 `filename*`).
- **BUG-02** Changing the password of a deleted account returns 401, not 500.
- The first-run welcome wizard showed through to the dashboard in the frosted themes; full-screen overlays now get a frosted backdrop.
  The wizard also no longer appears for a garage that already has vehicles (e.g. signing in on a new browser).

### Not in this release
- **SEC-04 / SEC-05** Next.js 14 → 15/16 and Electron 33 → current are a separate upgrade (breaking changes across all routes).
- SEC-11 (Android build hardening) and SEC-15 (encrypting stored SMTP/LubeLogger secrets).

## [1.18.1] — 2026-11-22

### Fixed
- Docker: the container always reported **unhealthy** — Next's standalone server binds `$HOSTNAME` (the container id under Docker), so the in-container healthcheck on 127.0.0.1 was refused. The image now sets `HOSTNAME=0.0.0.0` (and the compose file does too, for older images).
- Docker publishing: the image is pinned to `ghcr.io/anthonykphoto/buildverse` so the GitHub repo rename can't move it.
- Compose: Watchtower crash-looped on current Docker engines ("client version 1.25 is too old") — `DOCKER_API_VERSION=1.44`.

## [1.18.0] — 2026-11-21

### Added
- **Update the Docker server from the browser** — Settings → Access & Sync → Server updates (admin, server mode): shows the running and latest version (`GET /api/admin/update`, from the GitHub releases API) and an **Update now** button (`POST /api/admin/update`) that takes a `before-update` backup and asks the Watchtower sidecar (`POST /v1/update`, private compose network, bearer `UPDATE_TOKEN`) to pull the image and recreate the container; the page waits for the new version and reloads. Turned on by `UPDATE_TOKEN` in `.env`.

### Changed
- `docker-compose.yml`: the app container has a fixed `container_name: buildverse` (so Watchtower's name filter matches), Watchtower runs with `--http-api-update --http-api-periodic-polls`, and both get the token. **Existing servers need one manual `docker compose pull && docker compose up -d` (plus `UPDATE_TOKEN` in `.env`) to enable the button.**

## [1.17.0] — 2026-11-20

### Changed
- Links, the cask and the auto-updater now point at the renamed GitHub repo (`AnthonyKPhoto/Upshift-Garage`; the old URL redirects).

### Added
- **Sale alerts** — the scraper now reads the shop's crossed-out "was" price (JSON-LD `ListPrice`/`StrikethroughPrice`, product meta tags, then a struck-through/compare-at element next to the current price) into `TrackedProduct.listPrice`. A product is "on sale" when that price is ≥3% (and ≥50¢) above the current one. New per-product `notifySale` switch (default on for newly tracked products); the email fires when a sale *starts* (background check sees it on after `saleSeen` was off) and re-arms when it ends. "On sale" badge, crossed-out price and filter on the tracker; badge on the mod card.
- **Alert emails say which car they're for** — each item lists `vehicle — mod` for every not-yet-bought mod whose link matches the product.

## [1.16.0] — 2026-11-13

### Added
- **Homebrew cask** (`Casks/upshift-garage.rb`, regenerated by the release workflow's `update-cask` job) — `brew install --cask upshift-garage`.
- Product Tracker: **Sync from Mods by car** (`POST /api/products/sync` takes `vehicleIds`; `GET` lists cars with link counts), **Delete all** (`DELETE /api/products`, admin), filter by car.
- **Auto-remove bought products** — the scheduled check (and Refresh all / Sync) deletes tracked products whose linked mods are all Purchased / Installed / Removed; setting `autoRemoveBought` (default on), removal log shown as a dismissible banner.

### Changed
- Mods that are Purchased / Installed / Removed are no longer imported or trackable (sync skips them; "Track this price" is hidden and the API rejects it).

### Fixed
- Stale browser favicon: icons are cache-busted (`?v=2`) and an SVG icon is declared.

## [1.15.0] — 2026-11-13

BuildVerse is now **Upshift Garage**.

### Added
- **Product Tracker rebuild** — new layout (stat cards, filters, sort, sparklines), background price checks, optional email alerts
  (target reached, big drops, back in stock) sent as one digest, bulk alerts dialog, and price data read from schema.org/JSON-LD.
- **Shop comparison** — group the same part across shops; cheapest in-stock option is highlighted.
- **Mod ⇄ tracker links** — URL-normalized matching, one-click "Track this price", "use this price" on the mod, and linked mods on tracker cards.
- **Scheduled backups** — consistent snapshots (SQLite `VACUUM INTO`), configurable interval and retention, download / delete / restore (server mode).
- **Frosted-glass appearance** — Light Frosted, Dark Frosted and Clear Crystal materials with a floating switcher; custom background picture;
  sliders for glass opacity, blur, saturation, edge shine, shadow and corner roundness. Classic remains the default.
- Appearance options: custom accent colour, interface size, sidebar width, reduce motion, currency, show cents, date format.
- **macOS** desktop builds (Apple Silicon and Intel).
- New logo and generated icon set for the web app, Windows, macOS, Linux and Android.
- Docker: pre-update database copy on every boot; `APP_URL` setting; OCI image labels.
- Repository: SECURITY policy, issue and pull-request templates, screenshots, social-preview image.

### Security
- Fixed a sign-in bypass in server mode and tightened authorization for admin-only and cross-vehicle actions; roles are re-verified
  against the database; sessions shortened to 7 days.
- Hardened password-reset/welcome email links, file serving and upload limits, zip import/restore, product scraping (redirect and
  IP-literal handling, response size cap), image proxy removal, security headers, and desktop external-link handling.
- Stopped sending stored integration credentials to caller-supplied URLs; only `http(s)` links are accepted.
- Updated Next.js to 14.2.35 and applied non-breaking dependency fixes.
- `docker-compose.yml` now binds to `127.0.0.1` by default.

### Fixed
- "Refresh all" overwrote each product's all-time lowest price.
- A failed price check replaced a good price/title with a placeholder.
- "Out of stock" was styled like "in stock"; product prices were rounded to whole dollars.
- Desktop transfer-pack export/import relied on Windows-only PowerShell (now works on macOS and Linux).
- Desktop icons were never committed, so installers and the tray had no icon source.

### Changed
- Product renamed from BuildVerse to **Upshift Garage**. The desktop data folder (`…/BuildVerse`), database file names, repository,
  and Docker image path are intentionally unchanged so existing installs keep working.
