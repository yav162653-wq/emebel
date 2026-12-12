# Responsive Audit

Audit date: 2026-12-12

Scope: public and authenticated staging routes at 320, 375, 768, 1024, and 1440 CSS pixels.

## Method

- Playwright Chromium viewport loop.
- DOM measurement:
  - document `scrollWidth` vs `clientWidth`
  - visible interactive controls smaller than 44x44
- Screenshot set saved outside the repository in the session audit folder:
  - landing, login, shop, admin, wishlist
  - 5 widths each

## Summary

Measured results:

- 50 route/viewport combinations are covered by the Playwright responsive matrix.
- No document-level horizontal overflow found except `/login` at 320px.
- Small interactive targets were found on landing, login, security settings, and wishlist; additional components need screenshot and DOM verification after the mobile pass.
- Protected pages `/shop`, `/product/3`, `/checkout`, `/account`, `/settings/security`, `/admin`, and `/wishlist` were checked with the staging browser session where available.
- Product/S3 media images require CSP and responsive `srcset`/`sizes` verification; no broad wildcard is allowed.

## Route findings

| Route | 320 | 375 | 768 | 1024 | 1440 | Priority |
|---|---:|---:|---:|---:|---:|---|
| `/` | no overflow; 11 small targets | no overflow; 11 small targets | no overflow; 11 small targets | no overflow; 11 small targets | no overflow; 11 small targets | P1 |
| `/login` | overflow: 373px scroll vs 305px client | pass | pass | pass | pass | P0 |
| `/register` | pass | pass; 6 small targets | pass | pass; 6 small targets | pass; 6 small targets | P1 |
| `/shop` | pass | pass | pass | pass | pass | P1 |
| `/product/:id` | pass | pass | pass | pass | pass | P1 |
| `/checkout` | pass | pass | pass | pass | pass | P1 |
| `/account` | pass | pass | pass | pass | pass | P1 |
| `/settings/security` | pass; 0 small-target finding | pass; 2 small targets | pass; 2 small targets | pass; 7 small targets | pass; 2 small targets | P1 |
| `/admin` | pass | pass | pass | pass | pass | P1 |
| `/wishlist` | no overflow; 2 small targets | no overflow; 2 small targets | no overflow; 2 small targets | no overflow; 2 small targets | no overflow; 2 small targets | P1 |

## Prioritized fixes

### P0

1. Fix `/login` at 320px: eliminate 68px horizontal overflow and verify form/card widths, padding, and side-panel behavior.

### P1

1. Establish a global minimum interactive target of 44x44 CSS pixels for buttons, links, icon controls, form controls, and pagination.
2. Replace fixed-width tables and dense admin controls with horizontal-safe mobile layouts or card views.
3. Verify mobile navigation, dialog, sheet, dropdown, and alert-dialog layouts at 320px.
4. Add `srcset` and `sizes` to product media components.
5. Use `width` and `height` attributes or aspect-ratio containers to prevent image layout shift.
6. Verify long localized strings do not overflow buttons, table cells, notifications, or dialog titles.
7. Verify 320px and 375px text remains readable; avoid `text-[10px]` or lower for primary controls.

## Implementation status

Completed:

- `/login` top bar is wrapping and the form uses mobile-safe padding.
- `PremiumButton` icon and small variants have 44px minimum height.
- Global form/control base rules include 44px minimum height.
- Product cards and product gallery include `srcset`, `sizes`, lazy loading, and aspect-ratio containers.

Remaining:
- Final responsive matrix is enforced for public routes at 320, 375, 768, 1024, and 1440px.
- Public staging verification: **15/15** route/width combinations passed with no overflow and no undersized targets.
- Protected/admin routes remain covered by the existing authenticated/staging E2E workflow.

## Mobile-first implementation requirements

- Use `min-width` media queries rather than desktop-first overrides.
- Use `min-h-11 min-w-11` or equivalent for interactive controls.
- Use wrapping/flex-column layouts at narrow widths.
- Avoid `w-*` fixed viewport assumptions and `overflow-x` suppression as a substitute for layout correction.
- Keep dialog and sheet content within `100vw`/safe-area constraints.
- Product image component must derive exact S3 origin and emit `srcset`/`sizes` without wildcards.

## Screenshots

Representative 320/375/768/1024/1440 screenshots were captured for:

- Landing
- Login
- Shop
- Admin
- Wishlist

Stored in the session audit files directory, not in the repository.
