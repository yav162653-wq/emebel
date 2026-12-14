# Production header audit

Audit date: 2026-12-13
Production origin: `https://emebelpro.uz/`
Staging origin: `https://staging.emebelpro.uz/`

## Production landing header at 1440px

| Property | Production value | Rem token |
| --- | --- | --- |
| Header inner height | 80px | `--header-height: 5rem` |
| Inner max-width | 1280px | `80rem` |
| Horizontal padding | 24px each side | `--header-padding-x: 1.5rem` |
| Brand | `SPACE.` | `brand.name` locale fallback |
| Brand font-size | 24px | `--header-logo-font-size: 1.5rem` |
| Brand line-height | 32px | `--header-logo-line-height: 2rem` |
| Action gap | 8px | `--header-action-gap: 0.5rem` |
| Production action button height | 36px | production reference |
| Staging touch-target action height | 44px | `--header-action-height: 2.75rem` |
| Theme icon button | 32px production / 44px staging | `--header-icon-button-size: 2.75rem` |
| Icon size | 16px | `--header-icon-size: 1rem` |
| Action horizontal padding | 16px | `--header-button-padding-x: 1rem` |
| Action font-size | 12px | `--header-button-font-size: 0.75rem` |

Structure:

- fixed top navigation
- backdrop blur and bottom border
- 1280px max-width flex container
- left translated production brand
- right language, theme, Log In, and Shop Now actions

## Staging before / after

| Property | Before staging | After staging |
| --- | --- | --- |
| Brand text | `eMebelPro` from staging store setting | `SPACE.` translation fallback |
| Brand font-size | 30px | 24px |
| Brand line-height | 45px | 32px |
| Action button height | 44px | 44px enterprise touch target |
| Theme button | 44px | 44px enterprise touch target |
| Inner max-width | 1280px | 1280px |
| Inner padding | 24px | 24px |

Landing header actions use 44px minimum height across all widths to satisfy
enterprise touch targets; the remaining container, brand, padding, and layout
geometry follows the production header.

## Shop header parity baseline

Read-only production measurements on `/shop` show 80px horizontal padding at
1440px and 24px at 375px. The production brand is 24px/32px. Staging had 24px
padding at desktop, 16px at mobile, and a 30px/45px brand at desktop. The
staging header fix restores the production padding and brand geometry while
retaining 44px minimum interactive targets.

The drift was introduced by responsive typography on the shop brand and the
shop-header padding override. The shop header regression test now checks the
desktop and mobile measurements alongside the 44px mobile menu target.

## Validation

- Header audit: 0 static px findings, 0 `any`, 0 missing header tokens.
- Local 1440px Playwright: inner 1280px, padding 24px, brand 24px,
  44px action touch targets, action gap 8px, no overflow.
- 375px: action and icon heights 44px, no overflow.
- Root font size 200%: no horizontal overflow; header height and font size scale
  with rem units.
