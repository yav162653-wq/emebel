# Final responsive typography audit

Audit date: 2026-12-12
Audited PR revision: `842095e9ff9a5b19358eb1b223e76e7b8655890d`
Merge/deploy revision: `2db73c9646e8500c3b740033b48272648c98f15c`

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

On staging, `/`, `/login`, `/register`, and `/admin/products` returned HTTP 200
and had no horizontal overflow at all seven widths. The protected admin page
was checked unauthenticated, so this does not certify its authenticated
dashboard layout. At 320px, switching among English, Uzbek, and Russian kept
all four routes overflow-free (12 locale/route checks).

The live 320px homepage featured-product grid computed to two columns
(`124.4px 124.4px`) and displayed three product titles. The protected `/shop`
grid was independently confirmed by the post-merge Playwright test against the
same deployed revision.

## Deployment status

PR #63 was squash-merged as `2db73c9646e8500c3b740033b48272648c98f15c`.
Post-merge CI passed, followed by guarded staging deployment run
`48984942226`. Deployment reported `DEPLOYED_LIVE_SHA` equal to the merge SHA.
The deployment workflow smoke passed health, readiness, catalog, login, session,
and logout checks; independent requests to `/api/health`, `/api/ready`, and
`/api/products?limit=1` each returned HTTP 200.

The browser reported two existing homepage product images from
`sofmebel.uz` blocked by the staging Content Security Policy `img-src`; that
origin is not allowed by the deployed policy. This audit did not broaden the
image policy. Resolve the product image source or approve a narrowly scoped CSP
change separately.

Production was not touched.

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

The local Docker engine is unavailable, so the disposable-database Playwright
suite and runtime-role migration integration test could not run here. The
Playwright header regression test is present but has not run locally.
Authenticated admin responsive verification, staging deployment, live SHA
confirmation, and post-deploy smoke checks remain pending until CI is green
and the required PR approvals are present. Production remains untouched.
