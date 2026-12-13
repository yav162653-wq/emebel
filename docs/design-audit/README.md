# Design 1:1 audit

## Capture inventory

Captured production and staging independently, read-only, for 11 routes, 3 locales, and 8 CSS viewport widths:

- Routes: `/`, `/login`, `/register`, `/shop`, `/product/3`, `/checkout`, `/account`, `/settings/security`, `/admin/products`, `/admin`, `/wishlist`
- Locales: English (`en`), Russian (`ru`), Uzbek (`uz`)
- Widths: 320, 375, 600, 768, 1024, 1200, 1440, 1920
- Viewport height: 900 CSS pixels
- Inventory: 88 PNGs per locale and environment; 264 per environment, 528 paired captures total.
- Files: [`production/`](./production/) and [`staging/`](./staging/).

The browser used a device scale factor of 1.25 (for example, the 320 CSS-pixel viewport produces a 400-pixel-wide PNG). Captures waited for `networkidle` (up to 2.5 seconds) and then 300 ms before saving. Screenshots are viewport captures, not full-page captures. The CSV records PNG dimensions and pixel metrics.

## Drift results

See [`drift.csv`](./drift.csv) for the full page × locale × width matrix. Each row compares the corresponding production and staging screenshots. The comparison found 264 pairs with matching bitmap dimensions, 4 exact pixel matches, and 260 pairs with measurable pixel differences. Pixel differences are not automatically attributable to CSS: the production and staging content/data differ, and some staging assets and API requests fail. Do not interpret the aggregate difference as a pure design regression or claim 0-pixel parity.

Representative, directly observed differences:

| Area | Evidence | Classification |
|---|---|---|
| Catalog | Production showed 10 products; staging showed 3. Product imagery and catalog content also differed. | Dataset/content drift; compare layout only after aligning test data. |
| Staging media | Browser reported CSP blocks for `https://sofmebel.uz/img/...`; staging's `img-src` allows the staging host, Unsplash, and its S3 media host, but not that domain. | Blocked external assets; do not broaden CSP without an approved media-source strategy. |
| Admin products | The production capture was blank at the sampled viewport while staging showed the admin product list. | Authentication/session or route-state mismatch; not a safe CSS comparison. |
| Security settings | Production returned a 404 page; staging returned an empty page in the captured authenticated browser context. | Route/authentication mismatch; capture is not comparable. |
| Login | Staging includes a Telegram login action; production does not. | Documented staging-only addition in [`../design-additions.md`](../design-additions.md). |
| Staging requests | Some requests returned 404/429; the Uzbek wishlist capture showed an error state. | Transient/API state; affected pixels are not reliable design evidence. |

Both hosts returned HTTP 200 for all 11 top-level routes in the capture run, but HTTP 200 did not guarantee equivalent or successfully rendered page content.

## Prioritized fix plan

No visual fixes were applied. These items need resolution before a meaningful 0-pixel comparison:

1. **Make the audit data comparable:** align catalog fixtures and product IDs across environments; then recapture shop and product routes.
2. **Resolve media safely:** migrate staging product images to the approved staging media origin or another approved host. Do not add `sofmebel.uz` to CSP as a shortcut.
3. **Normalize test access and route state:** use a reviewed, equivalent read-only account/session for admin and account routes; determine why production security settings is 404 while staging is blank.
4. **Re-run visual comparison:** once content and route state are stable, fix evidenced layout differences in staging, prioritizing header/navigation, forms, cards, and footer. Production remains frozen.
5. **Validate each proposed fix:** recapture matching screenshots and compare element/layout regions; whole-page pixel equality is not meaningful while data or asset availability differs.

## Not started

- No staging visual fixes or deployment.
- No admin settings UI. The current backend exposes only public `GET /api/site-settings`; no settings mutation endpoint was found. Implementing Save/clear/live preview requires an authenticated write contract and permission checks.
- No “Not configured” component. It remains a documented proposal; see [`../design-additions.md`](../design-additions.md).
