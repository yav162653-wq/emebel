# Final responsive typography audit

Audit date: 2026-12-12
Audited PR revision: `3e66c77be97e24f6c5b212b35cae4a1739b749be`
Merge/deploy revision: `4a2bead17a7b437e0d3614261e920df9af49b3d9`

## Typography

- `client/src/index.css` contains 20 `clamp()` expressions: 19 responsive
  typography tokens and the body font-size declaration.
- The responsive CSS audit reports 0 static CSS `font-size` declarations,
  0 static arbitrary Tailwind font-size utilities, and no undefined typography
  tokens.
- Tailwind's responsive font-size scale maps to those clamp-backed tokens.
- Validation: `npm run test:responsive-css` passed.

## Line-clamp and constrained text inventory

There are 6 application `line-clamp-*` utility uses, plus the shared utility
definitions in `client/src/index.css`:

| UI area | Treatment |
| --- | --- |
| Product-card title (`FurnitureCard`) | Two-line clamp |
| Product-card description (`FurnitureCard`) | One-line clamp |
| Landing featured-product title | Two-line clamp |
| Wishlist product titles (`WishlistPage`, account wishlist) | Two-line clamp |
| Select option/value text | One-line clamp |
| Admin product name and material table cells | Single-line `truncate`, bounded table widths |

This is not a claim that every multi-line text block in the application is
clamped. Full descriptions, form guidance, headings, and other content-reading
surfaces remain complete rather than being silently truncated. Clamping is used
for compact previews and constrained controls; admin table cells use
single-line truncation.

## Breakpoints

The CSS tokens and Tailwind screens match the project responsive scale:

| Token | Value | Tailwind screen |
| --- | ---: | ---: |
| `--bp-compact` | `0` | unprefixed |
| `--bp-medium` | `600px` | `md` |
| `--bp-expanded` | `840px` | `lg` |
| `--bp-large` | `1200px` | `xl` |
| `--bp-xl` | `1600px` | `2xl` |

Tailwind also defines `sm` at `480px`; it is an additional intermediate
breakpoint and does not change the required scale above.

## Responsive browser verification

Hosted Playwright CI passed at 320, 375, 600, 768, 1024, 1200, and 1440 CSS
pixels. At each width, 11 routes had no horizontal overflow and all tested
interactive targets were at least 44 by 44 CSS pixels. The 320px product-grid
test confirmed two columns, square cover imagery, and two-line card titles.
The long-button-label truncation test also passed.

On the current staging deployment, a read-only Playwright sweep checked 11
routes at 320, 375, 600, 768, 1024, 1200, and 1440px in English, Uzbek, and
Russian (231 route/width combinations). No horizontal overflow or undersized
interactive targets were found. Unauthenticated `/shop` redirects to `/login`,
so this sweep does not certify authenticated shop or admin content. A shared
browser briefly displayed the authenticated Uzbek `/shop` view and its
products, but a reload redirected to
`/login`; the authenticated `/admin/products` layout was not verified. The
header regression and 320px two-column product grid tests passed in the
post-merge CI E2E suite, but were not exercised in an authenticated browser
against staging.

## Deployment status

PR #63 was squash-merged as `2db73c9646e8500c3b740033b48272648c98f15c`.
The follow-up package was delivered in PR #64 and squash-merged as
`4a2bead17a7b437e0d3614261e920df9af49b3d9`. Two approvals were recorded and
all PR and post-merge CI checks passed, including the 16-test Playwright suite.
Guarded staging deployment run `49005021992` succeeded and reported
`DEPLOYED_LIVE_SHA` equal to the merge SHA. The workflow smoke passed health,
readiness, catalog, login, session, and logout checks; independent requests to
`/api/health`, `/api/ready`, and `/api/products?limit=1` each returned HTTP 200.
The read-only browser sweep covered 231 locale/route/width combinations with no
horizontal overflow or undersized targets.

The browser reported two existing homepage product images from
`sofmebel.uz` blocked by the staging Content Security Policy `img-src`; that
origin is not allowed by the deployed policy. This audit did not broaden the
image policy. Resolve the product image source or approve a narrowly scoped CSP
change separately.

Production was not touched.

## Container spacing parity follow-up

Measured before this follow-up at a 1440px viewport:

| Environment | Container max-width | Container horizontal padding | Container box edges | Content edges |
| --- | ---: | ---: | ---: | ---: |
| Production | 1280px (`80rem`) | 24px (`1.5rem`) | x=80..1360 | x=104..1336 |
| Staging, before fix | 1200px | 80px (`5rem`) | x=120..1320 | x=200..1240 |

This follow-up sets `--container-max-width: 80rem` and
`--container-padding-x: clamp(1rem, 2vw, 1.5rem)`. Tailwind `.container` and
landing-page horizontal gutters use those shared tokens. The build output
contains `.container { max-width: 80rem; }`, `.max-w-7xl {
max-width: var(--container-max-width); }`, and the custom-property padding.
The expected geometry at 1440px is therefore a 1280px-wide container, 24px
inner padding, and 104px content inset from each viewport edge.

The E2E suite now checks the container and landing header padding at 320, 375,
600, 768, 1024, 1200, and 1440px. At widths through 1200px, padding is clamped
to at least 16px and scales to 24px; at 1440px the container is capped at
1280px. Local typecheck, lint, production build, responsive CSS audit, and
`git diff --check` passed. PR #67 and its post-merge CI passed, including the
new Playwright regression test.

Authenticated `/admin/products` responsive verification remains incomplete:
the available browser session is an unauthenticated shop session and redirects
away from `/admin/products`. No credentials were requested or handled.

PR #67 merged as `627230e1bdf1334408a0c74ce0d95fe84d70f3f5`. Guarded staging
deployment run `49013606574` failed while pulling the immutable application
image; the deployment script automatically restored the prior live SHA
`4a2bead17a7b437e0d3614261e920df9af49b3d9`. The SSM command output reported:
`no space left on device` while extracting the containerd layer under
`/var/lib/containerd`. A read-only post-rollback check reported `/dev/root`
77G total, 76G used, 1.3G available (99%); Docker reported 56 images, 76.56GB
total, and 72.27GB reclaimable. The image inventory contained numerous older
immutable staging tags with no container references. Production and staging
containers were observed healthy; no production resources or data were
changed.

PR #69 merged as `3fe2c38afacb17e5d0e7051f6348f8dde27d4bb3`. Its cleanup is
scoped to the exact staging ECR repository, protects the previous live image
and target release tags, and skips images referenced by any container. It does
not prune production tags, containers, or volumes.

Guarded staging deployment run `49024720266` passed both ECR image scans
(0 Critical, 0 High findings), removed 48 unused tags, deployed live SHA
`3fe2c38afacb17e5d0e7051f6348f8dde27d4bb3`, and passed health, readiness,
catalog, login, session, and logout smoke checks. `/api/health`,
`/api/ready`, and `/api/products?limit=1` independently returned HTTP 200.
Live disk usage changed from 76G/77G (99%) to 16G/77G (20%) and Docker
reported 12 images totaling 12.02GB after cleanup.

At 1440px against live staging, Playwright measured a 1280px container,
24px left/right padding, and 1280px `max-width`. The body had no horizontal
overflow. With a 15px browser vertical scrollbar in the test viewport,
the measured container left edge was 72.4px and content edge was 96.4px;
the CSS geometry is the production target. Production remains unchanged.

Authenticated `/admin/products` verification was completed with a shared admin
session. Playwright checked 320, 375, 600, 768, 1024, 1200, and 1440px:
`document.body.scrollWidth > window.innerWidth` was false at every width and
zero visible `button`, `a`, `input`, `select`, `textarea`, and
`[role="button"]` targets were smaller than 44px. The 320px, 375px, 600px,
768px, 1024px, 1200px, and 1440px body widths matched their corresponding
viewport widths. The admin product table, search controls, category filters,
add/edit/delete actions, and sidebar remained visible without horizontal
overflow. Existing `sofmebel.uz` product-image CSP blocks were separately
recorded and not expanded.

## Follow-up package: header, footer, pages, and optional products

The localized header regression was caused by rendering the full category list
inside a width-constrained desktop navigation row. Uzbek and Russian labels
need more horizontal space than the English labels. The updated header limits
the desktop primary row to four categories and moves the remaining categories
to a translated “More” menu; narrower layouts use the existing single-line,
scrollable category rail. A Playwright test now covers EN/UZ/RU at all seven
required widths and checks for overlap, clipping, and document overflow.

The brand name is configurable through the existing store settings and falls
back to the translated `brand.name` when blank. A shared `Footer` now supports
1/2/4-column mobile/tablet/desktop layouts, with independently configurable
links, contact, and social sections. The admin editor stores optional social
URLs and only renders configured links.

Public content pages now have a shared slug and separate Uzbek, Russian, and
English title, body, image URL, and SEO fields. Admin saves default to draft;
publishing requires English title and body, and missing locale content falls
back to English. Public pages are served at `/page/:slug` from the API. Page
images are accepted only from origins already configured for the site media
policy; this change does not add any CSP source.

Product creation now requires only name and price. Empty category resolves to
“Other”, missing currency uses the configured store base currency, stock is
zero, and absent image/metadata remain blank. Database defaults for optional
metadata were changed for new products only; existing product rows are not
rewritten.

### CSP and image-source decision

The staging CSP must not be widened to include `sofmebel.uz` without explicit
approval and confirmation of asset rights. Preferred resolution is to move
only owned or licensed assets to the existing private S3 media bucket and
serve them from an already configured media origin. This avoids expanding the
browser trust boundary; it adds S3 storage, request, and possible data-transfer
costs ([Amazon S3 pricing](https://aws.amazon.com/s3/pricing/)). No image was
copied and no CSP policy was changed by this package.

### Pending verification

Local validation rerun for this follow-up package:

| Check | Result |
| --- | --- |
| `npm run check` | Passed |
| `npm run lint` | Passed |
| `npm run build` | Passed (third-party Rollup comment warnings only) |
| `npm test` | 312 passed: 296 server/API, 10 RBAC, 6 site-content |
| `npm run test:client` | 56 passed across 24 files |
| `npm run test:deployment` | 35 passed |
| `npm run test:e2e:safety` | 5 passed |
| `git diff --check` | Passed; Git reported the existing LF-to-CRLF conversion warning for `use-page-title.ts` |

Earlier targeted validations also passed for store settings (7 tests), i18n
(3), hardcoded-text scanning (0 findings), responsive CSS (19 clamp-backed
typography tokens and 0 static font-size declarations), and product category
defaults (4 tests). Prisma generation and schema validation passed without
connecting to a database.

The local Docker engine is unavailable. The disposable-database E2E and
runtime-role integration suites passed in GitHub CI, not locally.
Authenticated admin responsive verification remains pending. All other listed
PR, CI, staging deployment, live-SHA, and smoke-check requirements are
complete. Production remains untouched.
