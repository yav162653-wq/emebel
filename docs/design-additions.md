# Design additions: production vs. staging

This note separates staging-only additions from the production design baseline. Production was inspected read-only; no production state was changed.

## Telegram login

- **Observed in staging:** The login form includes a “Telegram orqali kirish” action below the username/password form.
- **Observed in production:** No Telegram login action was present in the inspected login page.
- **Treatment:** Keep this as a separately documented staging addition. Do not count it as a missing production element or use it to change the frozen production design.
- **Placement:** Below the standard credential action on the login form.

## Registration copyright content

- **Observed in production:** `© 2026 Space Furniture`.
- **Observed in staging:** `© 2026 SPACE.`.
- **Classification:** Brand-content/configuration drift, not a CSS difference or a new design element.
- **Treatment:** Leave the configurable staging brand unchanged; do not hardcode a production-only value as part of this visual fix.

## “Not configured” warnings

- **Observed:** No “not configured” warning was identified in the captured route set.
- **Status:** This remains a proposed new UX addition, not an existing staging element.
- **Proposed behavior:** Where optional contact, social, or page content is absent, show a localized notice and an admin link; hide empty footer sections and use the store name if a logo is absent.
- **Dependency:** The admin settings routes and corresponding write API do not exist yet. Do not expose a link to a non-existent route; add the warning only when the destination is available.
- **Localization:** Use the existing UZ/RU/EN translation system; translation strings and exact placement need review with the implemented form layouts.

## Scope and guardrails

These are additions, not parity fixes. Production remains read-only and frozen. Any implementation or deployment must be limited to staging until explicitly reviewed.
