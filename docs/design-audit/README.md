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

## Pair-by-pair root-cause categories

`drift.csv` retains the measured pixel metrics and now adds a `cause_category`
and `cause_evidence` for every one of the 264 rows. There are 260 differing
pairs and 4 exact matches. Categories describe the primary observable cause
for that route; they are not claims that every differing pixel has one cause.
Where content, assets, route state, or the page implementation differs, CSS
parity cannot be measured independently.

| Route | Diff pairs | Category | Evidence and CSS assessment |
|---|---:|---|---|
| `/` | 24 | Real CSS | Hero title scale, wrapping, and vertical placement differ; compare CSS after locking text and assets. |
| `/login` | 24 | Real CSS + addition | Form/split-panel typography and spacing differ; Telegram login is staging-only. |
| `/register` | 24 | Real CSS + content | Form/hero spacing and typography differ, and form copy/placeholders are not identical. |
| `/shop` | 24 | Mixed: data, assets, CSS | Production shows 10 products and staging 3; staging has blocked external product images; header/navigation layout also differs. |
| `/product/3` | 24 | Mixed: data, asset, route identity | Production and staging resolve different product records; the staging record's external image was blocked before the CSP change. |
| `/checkout` | 20 | Content/render state | Four pairs are pixel-exact; remaining differences are concentrated at wider widths and do not show a clearly isolated layout cause. |
| `/account` | 24 | Route/auth/user state | The environments render different account identity and linked-auth content. |
| `/settings/security` | 24 | Route/auth | Production rendered the security page while staging rendered a not-found/blank state. |
| `/admin/products` | 24 | Mixed: data, assets, possible CSS | Product counts and image availability differ; this prevents isolating table/card styling. |
| `/admin` | 24 | Admin data and implementation | Dashboard labels, metrics, and panel layout differ; align the same admin build and data before attributing remaining pixels to CSS. |
| `/wishlist` | 24 | Route/API state | Production showed the empty state while staging showed an API/error state in the captured run. |

The route-level labels are attached to every matching locale/viewport row in
the CSV, so the 260 differing pairs are individually addressable. The
categories overlap in the mixed cases. The definite visual CSS candidates are
the home hero, login/register form layout, shop header/navigation, and admin
overview. A local-only CSS/layout change now sets the desktop login and
registration branding panels to 75vh;
temporary screenshot comparisons showed improvement at login/1024px and
register/1920px. Copy, imagery, Telegram login, and mobile layouts are
unchanged. This is not deployed to staging, and comparable data and route
state are still required before claiming design parity or addressing the
other candidates.

The staging CSP exception was applied after these captures. A browser check
loaded the actual `sofmebel.uz` image (1280px natural width) with no CSP
violation, but the original screenshots and pixel metrics have not been
recaptured. The protected product route redirects unauthenticated browsers to
login, so a post-fix product-page recapture requires the approved staging audit
session. Do not treat the current CSV as post-CSP visual regression evidence.

Representative, directly observed differences:

| Area | Evidence | Classification |
|---|---|---|
| Catalog | Production showed 10 products; staging showed 3. Product imagery and catalog content also differed. | Dataset/content drift; compare layout only after aligning test data. |
| Staging media | The original capture's CSP blocked `https://sofmebel.uz/img/...`; the current staging Helmet header allows that exact origin through `IMAGE_CDN_ORIGINS`, along with its staging host and S3 media origin. | Historical asset drift; migrate images to approved staging media, then remove the temporary origin. |
| Admin products | The production capture was blank at the sampled viewport while staging showed the admin product list. | Authentication/session or route-state mismatch; not a safe CSS comparison. |
| Security settings | Production returned a 404 page; staging returned an empty page in the captured authenticated browser context. | Route/authentication mismatch; capture is not comparable. |
| Login | Staging includes a Telegram login action; production does not. | Documented staging-only addition in [`../design-additions.md`](../design-additions.md). |
| Staging requests | Some requests returned 404/429; the Uzbek wishlist capture showed an error state. | Transient/API state; affected pixels are not reliable design evidence. |

Both hosts returned HTTP 200 for all 11 top-level routes in the capture run, but HTTP 200 did not guarantee equivalent or successfully rendered page content.

## Homepage follow-up

A controlled homepage comparison captured production and staging for 3 locales
and 8 widths (320, 375, 600, 768, 1024, 1200, 1440, 1920), at 900 CSS-pixel
height and device scale factor 1.25. Production was read-only. A browser-only
CSS probe on staging aligned the hero typography, 24px gutters, and CTA sizing;
it did not modify staging source or deploy anything.

For the probe, changed-pixel rates at widths 600–1920 ranged from 0.14–0.44%
for EN, 0.22–0.69% for RU, and 0.23–0.73% for UZ. At 320 and 375px, EN was
1.94–2.22% and UZ was 2.16–2.26%. RU remained 18.86–20.49% because its
localized brand-line content differs and shifts the centered hero stack; this
is content drift and was not corrected with CSS. These are probe comparisons,
not post-deployment visual-regression results, and none demonstrates 0px
parity.

A local-only homepage source adjustment is now on branch
`fix/landing-hero-production-parity`: hero-scoped typography tokens, the
production 60px/96px title sizes and 768px transition, 24px gutters, and
measured CTA dimensions. TypeScript, lint, build, and the responsive-CSS audit
pass. It has not been pushed or deployed; the screenshots above were captured
before this source change and must not be presented as validation of a staging
deployment.

## Prioritized fix plan

PR #87's desktop auth-panel adjustment is merged but has not been verified on
the live staging revision. The remaining items need resolution before a
meaningful 0-pixel comparison:

1. **Make the audit data comparable:** align catalog fixtures and product IDs across environments; then recapture shop and product routes.
2. **Resolve media safely:** migrate staging product images to the approved staging media origin or another approved host. Do not add `sofmebel.uz` to CSP as a shortcut.
3. **Normalize test access and route state:** use a reviewed, equivalent read-only account/session for admin and account routes; determine why production security settings is 404 while staging is blank.
4. **Re-run visual comparison:** once content and route state are stable, fix evidenced layout differences in staging, prioritizing header/navigation, forms, cards, and footer. Production remains frozen.
5. **Validate each proposed fix:** recapture matching screenshots and compare element/layout regions; whole-page pixel equality is not meaningful while data or asset availability differs.

## Not started

- PR #87 was squash-merged as `dade75ef1aeb76dbc6f9792cf588dd0a59b8f696`. The live staging revision has not been verified against that merge.
- The homepage adjustment is local-only and not deployed. The only live staging change recorded here remains the temporary CSP environment setting.
- PR #85 merged the admin site-settings UI and write API to `main`; the live staging revision has not been redeployed to that commit.
- No “Not configured” warning component. It remains a documented proposal; see [`../design-additions.md`](../design-additions.md).
