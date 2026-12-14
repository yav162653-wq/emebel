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
overview. PR #87 (`dade75e`) set the desktop login and registration branding
panels to 75vh, which differed from production's full-height panels. PR #92
(`1fb2894`) removed that sizing and added auth-scoped typography, header, and
button rules. Its staging deployment is run `49344138126`; the run verified
live SHA `1fb28944ee0abf5a9584c3bbaed2dde075742dde` and passed health,
readiness, catalog, login, session, and logout smoke checks.

After PR #93, the 44px global minimum still enlarged the mobile login/register
topbar controls, changing the account-action group layout. The follow-up
`fix/auth-topbar-visual-target-parity` keeps compact control dimensions and
uses 44px pseudo-element hit areas; it is local and not deployed yet. Production
remains read-only, and visual parity must be rechecked after staging deployment.

Post-PR #93 measurements confirm login/register form geometry matches
production at 1440×1000 and 375×812, including headings, fields, submit
buttons, and legal text. The overall topbar heights also match (84px login,
88px registration). At 375px, however, production's topbar controls are
32–36px high and the account-action group is 36–40px high; staging's global
44px minimum makes the controls 44px and the group 64px high. This is the
remaining layout issue addressed by the local follow-up above. TypeScript,
lint, the responsive CSS audit, localization tests, and production build pass.
The isolated Playwright suite could not start because Docker Desktop's engine
is unavailable; the follow-up is not deployed or visually verified. Do not
claim whole-page 0-pixel parity. Telegram login and registration copyright
remain separately documented content differences.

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

PR #88 (`6f9b90c4a70dfb2240e7df288197305c8b42c6d4`), PR #89
(`ac5fa6116e8dcfc90d14baf564b4305aa67b03a1`), and the mobile constraint fix,
PR #90 (`b7972c400b2481bd72fb14266f5d7f30677ebfbe`), are merged. Staging
deployment workflow `49190285791` verified PR #90's exact live SHA and passed
health, readiness, catalog, login, session, and logout smoke checks. Production
was read-only.

After PR #90's deployment, 24 homepage pairs were captured: EN/RU/UZ at 320,
375, 600, 768, 1024, 1200, 1440, and 1920 CSS pixels (900px height, DPR 1.25).
All 48 pages returned HTTP 200; the hero image loaded and no request failures
were recorded. Strict full-viewport changed-pixel rates were:

| Locale | 320 | 375 | 600 | 768 | 1024 | 1200 | 1440 | 1920 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| EN | 1.6273% | 1.2990% | 0.4683% | 0.3657% | 0.2744% | 0.2341% | 0.1951% | 0.1464% |
| RU | 29.7667% | 22.9790% | 0.8132% | 0.6352% | 0.4765% | 0.4065% | 0.3388% | 0.2541% |
| UZ | 25.1044% | 1.4277% | 0.8604% | 0.6722% | 0.5042% | 0.4303% | 0.3585% | 0.2690% |

This is not 0px parity: zero of 24 pairs matched exactly. Hero geometry
(brand/title/description/actions and CTA boxes) matched for 21 of 24 pairs.
The three remaining geometry mismatches are RU/320, RU/375, and UZ/320.

Production keeps the English brand line in RU and UZ, while staging localizes
it. On RU/320 and RU/375, the English line and intrinsic content expand
production's hero wrapper to 404.8px; staging remains constrained to the
viewport. At UZ/320, production expands to 320.61px while staging remains
320px. This is content drift coupled to production's mobile overflow behavior.
Resolving it requires choosing canonical brand copy and mobile behavior; a
CSS-only change would either conceal different text or reproduce the overflow.
No further CSS-only parity change is made without that decision.

PR #89 aligned the brand line-height (16px), buttons' 40px horizontal padding,
and primary CTA icon gap. PR #90 constrained the staging hero and CTA links to
the viewport, matching production geometry in EN/320 and the other 20
geometry-matching pairs. The final manifest and screenshots are retained in
`homepage-parity-final-20261214`.

## Prioritized fix plan

The hero typography/CTA correction and 320px viewport constraint are deployed.
The RU/UZ narrow-screen copy/overflow mismatch needs a content/design decision.
Remaining pages need comparable data and route state before a meaningful CSS
comparison:

1. **Make the audit data comparable:** align catalog fixtures and product IDs across environments; then recapture shop and product routes.
2. **Resolve media safely:** migrate staging product images to the approved staging media origin or another approved host. Do not add `sofmebel.uz` to CSP as a shortcut.
3. **Normalize test access and route state:** use a reviewed, equivalent read-only account/session for admin and account routes; determine why production security settings is 404 while staging is blank.
4. **Re-run visual comparison:** once content and route state are stable, fix evidenced layout differences in staging, prioritizing header/navigation, forms, cards, and footer. Production remains frozen.
5. **Validate each proposed fix:** recapture matching screenshots and compare element/layout regions; whole-page pixel equality is not meaningful while data or asset availability differs.

## Remaining work

- No further homepage CSS-only work is pending until the RU/UZ brand copy and
  mobile overflow behavior are resolved.
- Shop, product, account, and admin comparisons remain blocked on equivalent
  catalog data, assets, and approved route/auth state.
- No “Not configured” warning component. It remains a documented proposal; see
  [`../design-additions.md`](../design-additions.md).
