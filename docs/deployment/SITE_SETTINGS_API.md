# Public site settings API

`GET /api/site-settings?locale=uz|ru|en` resolves the request's `Host` header
to `organizations.domain`. Domains are stored without a scheme, port, path, or
trailing dot and must be lowercase. Unknown hosts return `404`; the endpoint
does not fall back to another tenant's settings.

The organization `baseLocale` defaults to `uz`. An omitted locale uses that
base locale; a supplied locale is returned as requested, with each empty or
missing localized value falling back to the base settings and then `null` (or
an empty theme/footer value). Supported locales are `uz`, `ru`, and `en`.

The response contains `locale`, `baseLocale`, `brand`, `contact`, `footer`,
`theme`, and `localeOverrides`. The `site_settings` row is one-to-one with an
organization. Its JSON fields have the following shape:

- `brand`: optional `name` and HTTPS `logoUrl`.
- `contact`: optional `phone`, `email`, `address`, `deliveryInstructions`, and
  `paymentInstructions`.
- `footer`: the existing footer section and social-link configuration.
- `theme`: optional hex `primaryColor`, `accentColor`, `backgroundColor`, and
  `textColor`.
- `localeOverrides`: optional partial values for each supported locale.

Valkey caches the resolved response under a tenant-and-locale key for 300
seconds. The HTTP response is publicly cacheable for the same interval and
varies by `Host`. Cache failures are logged and the database remains the source
of truth.

The existing `GET /api/store/settings` response remains unchanged and is
marked with `X-Deprecated: use /api/site-settings`. The schema migration does
not backfill the legacy global `store_settings` row into any organization.
Before enabling this endpoint for a tenant, provision its lowercase domain and
tenant-specific site settings in the database.
