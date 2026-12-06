# Domain and HTTPS setup

This guide assumes the application runs on one AWS EC2 host with the Compose
app bound to `127.0.0.1:5000`, as in the repository deployment model. Choose
either Nginx or Caddy as the public reverse proxy; do not run both for the same
listener. This guide prepares configuration only and does not change DNS,
certificates, firewall rules, or the running deployment.

## 1. Prepare production settings

Copy `.env.production.example` to `.env.production` on the host (or use an
approved secret manager). Replace every placeholder with a unique secret;
never use the example placeholders in production. Generate URL-safe passwords
and long tokens, for example with `openssl rand -hex 32`, and restrict the
populated file:

```sh
chmod 600 .env.production
```

Set `APP_ORIGIN=https://emebelpro.uz`. `APP_ORIGIN` is the application's
allowlist for CORS and unsafe-request origin checks; `CORS_ORIGIN`,
`COOKIE_SECURE`, and `CSRF_SECRET` are not application settings. In
production, the session cookie is automatically `Secure`, `HttpOnly`, and
`SameSite=Lax`. Its domain is intentionally host-only; do not set a parent
cookie domain unless sharing a cookie across subdomains is an explicit
requirement.

Keep PostgreSQL and Valkey private. The Compose app port should remain bound to
loopback; do not expose port 5000 publicly. Keep database passwords URL-safe
because Compose uses them to construct the PostgreSQL connection URL.

## 2. Configure DNS and network access

After the domain is active, create DNS records pointing to the host's stable
public address (prefer an Elastic IP over an address that can change):

| Name | Type | Value |
| --- | --- | --- |
| `emebelpro.uz` | A | AWS Elastic IP |
| `www.emebelpro.uz` | CNAME | `emebelpro.uz` |

If the DNS provider does not support a CNAME at this name, use an A record for
`www` pointing to the same address. Remove any stale AAAA record unless IPv6
is configured on the host. Allow inbound TCP 80 and 443 in the AWS security
group and host firewall. Keep SSH restricted to trusted administration
addresses.

Wait until both names resolve to the intended host before requesting a
certificate:

```sh
dig +short A emebelpro.uz
dig +short A www.emebelpro.uz
```

## 3. Choose and configure one TLS proxy

### Nginx with Let's Encrypt

The checked-in [Nginx sample](../../nginx/emebelpro.uz.conf) references
certificate files, so do not enable its full HTTPS configuration before those
files exist. First install Nginx and Certbot, then temporarily configure an
HTTP-only virtual host for both names:

```sh
sudo mkdir -p /var/www/certbot
sudo tee /etc/nginx/sites-available/emebelpro.conf >/dev/null <<'NGINX'
server {
    listen 80;
    server_name emebelpro.uz www.emebelpro.uz;

    location ^~ /.well-known/acme-challenge/ {
        root /var/www/certbot;
        default_type text/plain;
        try_files $uri =404;
    }

    location / {
        return 404;
    }
}
NGINX
sudo ln -sfn /etc/nginx/sites-available/emebelpro.conf /etc/nginx/sites-enabled/emebelpro.conf
sudo nginx -t
sudo systemctl reload nginx
```

Request the certificate only after DNS resolves to this host and inbound port
80 is reachable:

```sh
sudo mkdir -p /var/www/certbot
sudo certbot certonly --webroot -w /var/www/certbot \
  -d emebelpro.uz -d www.emebelpro.uz \
  --email ADMIN_EMAIL --agree-tos --no-eff-email
```

From the project directory, install the full sample configuration, then test
and reload Nginx:

```sh
sudo install -m 0644 nginx/emebelpro.uz.conf /etc/nginx/sites-available/emebelpro.conf
sudo nginx -t
sudo systemctl reload nginx
sudo certbot renew --dry-run
```

The sample redirects HTTP and `www` traffic to `https://emebelpro.uz` and
proxies requests to the loopback app. It overwrites `X-Forwarded-For` with the
direct peer address to match the application's one-proxy-hop trust setting.
If another trusted load balancer or CDN is placed in front, review the proxy
chain and forwarded-header trust before deployment.

### Caddy with automatic HTTPS

Install Caddy and use the repository [Caddyfile](../../Caddyfile). Caddy
obtains and renews certificates automatically when DNS resolves correctly
and ports 80/443 are reachable:

```sh
sudo install -m 0644 Caddyfile /etc/caddy/Caddyfile
sudo caddy validate --config /etc/caddy/Caddyfile
sudo systemctl reload caddy
```

If an AWS Application Load Balancer already terminates TLS, use its ACM
certificate and follow that ingress design instead of adding a second public
TLS proxy or running Certbot on the instance.

## 4. Deploy and verify

Before changing a live deployment, identify its current Compose project,
database, and secret source; take a verified backup and follow the existing
release/migration procedure. Do not start a second production database stack
or point the app at a new database as part of domain setup.

After the existing deployment is configured with the production environment,
verify:

```sh
curl -fsS https://emebelpro.uz/api/health
curl -fsS https://emebelpro.uz/api/ready
```

In a browser, confirm that `/api/csrf-token` and login requests use
`https://emebelpro.uz`, the session cookie has `Secure`, `HttpOnly`, and
`SameSite=Lax`, and authenticated requests retain the session. Check the
browser Network panel and server logs for CORS, origin-validation, CSRF, or
session-store errors if login still fails.
