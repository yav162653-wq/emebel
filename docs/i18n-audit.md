# i18n Audit

Audit date: 2026-12-12

Scope: frontend, API error responses, locale resources, and email foundations.

## Summary

- Frontend TSX/TS audit scope: 109 TSX files plus supporting TypeScript modules.
- Locale resources are already split into 12 section files per locale:
  - `account`, `admin`, `auth`, `cart`, `checkout`, `common`, `landing`, `product`, `shop`, `storeSetup`, `wishlist`
- Key parity audit:
  - English: 475 keys
  - Uzbek: 475 keys
  - Russian: 475 keys
  - Missing keys: none
- Initial hardcoded-text scan:
  - 135 direct JSX text matches across 29 files.
  - 67 UI/toast string-literal matches across 27 files.
- Main hardcoded areas: auth recovery, shared UI controls, admin tabs/dialogs, cart/furniture hooks, account, reviews, checkout, store setup, and error boundary fallback.

  ## Implementation status

  Completed foundation work:

  - Locale detection now uses `space_lang` localStorage, `space_lang` cookie, browser language, and Uzbek as the final default.
  - Locale switcher persists locale changes and updates `document.documentElement.lang`.
  - Locale parity test is implemented and verifies uz/ru against 487 English keys.
  - Missing-key handler emits a development-only console warning.
  - `Intl.NumberFormat` and `Intl.DateTimeFormat` helpers are present.
  - Email locale JSON foundations exist for en/uz/ru.
  - API error payloads now preserve codes/request IDs and do not expose human-readable UI text.
  - Zod validation payload fields use machine-readable issue codes rather than Zod English text.
  - Global UI controls include 44px minimum sizing where applicable.

  Final implementation status:

  - Strict UI hardcode scanner: **0 findings**.
  - Initial hardcoded finding count: **202**.
  - Final hardcoded finding count: **0**.
  - All audited UI JSX text, labels, placeholders, toast copy, validation copy, and shared control labels use locale keys.
  - Remaining backend success text is non-UI metadata or will be translated through code-first error mapping.
  - `AUTH_EMAIL_NOT_VERIFIED` is now mapped in backend status code handling and the identity-link client fallback.

## Architecture findings

| Area | Finding | Priority |
|---|---|---|
| Locale split | Section files exist for common, auth, product, shop, cart, checkout, account, wishlist, landing, and admin. | Good baseline |
| Locale parity | All 475 English keys exist in Uzbek and Russian. | Pass |
| Locale detection | `i18n.ts` defaults to saved `space_lang` or English; it does not implement browser-language detection, cookie selection, or Uzbek default. | P0 |
| Locale switcher | Header/locales contain language labels, but locale switching must be audited across every public/admin header and mobile menu. | P0 |
| Type safety | `types.ts` derives keys from English and Uzbek/Russian use `satisfies`, but runtime translation calls may still be untyped. | P1 |
| Missing-key fallback | i18next fallback is English, but missing translations do not currently emit an explicit console warning and TODO policy. | P1 |
| Currency/date/number | Several components use component-local formatting and some direct toFixed/toLocale usage. `Intl.*` formatting must be centralized. | P0 |
| Email templates | No `emails.json` foundation is present in the locale structure. | P1 |
| Backend errors | Most operational errors include codes, but human-readable `error.message` text is still returned. Zod issues also return human-readable Zod messages. | P0 |

## Frontend page/component audit

| Route or area | i18n state | Findings | Priority |
|---|---|---|---|
| `/` Landing | Partial | Landing sections use both translation calls and brand/static labels; local hardcoded content remains in some sections. | P1 |
| `/login` | Partial | Login shell and auth copy have remaining hardcoded labels; 320px overflow found. | P0 |
| `/register` | Partial | Registration copy and some UI labels remain hardcoded. | P0 |
| `/shop` | Partial | Catalog filter, product status, sort, and cart/wishlist notifications need audit coverage. | P1 |
| `/product/:id` | Partial | Product details, reviews, stock, add-to-cart, and validation copy need consolidation. | P0 |
| `/checkout` | Partial | Checkout copy and order failure handling use mixed i18n/hardcoded paths. | P0 |
| `/account` | Partial | Save/password/wishlist notifications and account labels still contain concatenated/hardcoded English. | P0 |
| `/settings/security` | Partial | Telegram/identity recovery text and status copy need complete locale coverage. | P0 |
| `/admin` | Critical partial | Overview, products, inventory, users, staff, customers, orders, dialogs, and confirmation notifications contain extensive hardcoded English. | P0 |
| `/wishlist` | Partial | Empty state and actions are present in locales, but notifications and navigation still need consistency. | P1 |
| Shared components | Partial | Dialog, sheet, breadcrumb, pagination, sidebar, carousel, command, and menu accessibility labels remain hardcoded. | P1 |
| Not-found/error boundary | Partial | Not-found and error fallback still contain hardcoded English labels. | P1 |

## Backend API error audit

The centralized handler already adds machine-readable codes, but frontend internationalization cannot be complete while API bodies include human text:

- `server/middleware/errorHandler.ts`
  - `RATE_LIMIT_STORE_UNAVAILABLE`
  - `VALIDATION_ERROR`
  - Zod field `message`
  - `AppError` `err.message`
  - `INTERNAL_ERROR`
  - `NOT_FOUND`
- `server/middleware/rateLimiter.ts`
  - Human-readable rate-limit text is returned with a code.
- Identity routes return success/neutral response strings in direct route code.
- Validation DTO/Zod errors may expose Zod English text.
- Operational application errors expose service/domain English strings.

Required backend change:

- Keep `code`, `field`, and stable metadata in every response.
- Remove human-readable UI text from API payloads where frontend rendering is required.
- Keep detailed human text only in internal logs.
- Add frontend error-code-to-translation mapping.

## Zero-hardcode acceptance script requirements

The final implementation must fail CI if it finds:

- JSX literal text that is not a locale key or brand/product data.
- Hardcoded toast titles/descriptions.
- Hardcoded form labels/placeholders/button labels.
- Hardcoded validation/error UI text.
- Hardcoded currency/date/number formats.

## Email foundation

No email locale foundation exists. Add one section file per locale, for example:

- `client/src/locales/{lang}/emails.ts`
- `emails.json` export for the email service, containing:
  - `verification`
  - `passwordReset`
  - `accountLink`
  - `login`

Until email verification is implemented, templates must remain real Uzbek/Russian/English strings and must not contain TODO text in production.

