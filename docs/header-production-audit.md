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
| Action button height | 36px | `--header-action-height: 2.25rem` |
| Theme icon button | 32px square | `--header-icon-button-size: 2rem` |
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
| Action button height | 44px | 36px at 1440px |
| Theme button | 44px | 32px at 1440px |
| Inner max-width | 1280px | 1280px |
| Inner padding | 24px | 24px |

At widths below 1200px, landing header actions use 44px minimum height to
retain enterprise touch targets; desktop 1200px+ retains production geometry.

## Validation

- Header audit: 0 static px findings, 0 `any`, 0 missing header tokens.
- Local 1440px Playwright: inner 1280px, padding 24px, brand 24px, action 36px,
  theme 32px, action gap 8px, no overflow.
- 375px: action and icon heights 44px, no overflow.
- Root font size 200%: no horizontal overflow; header height and font size scale
  with rem units.
