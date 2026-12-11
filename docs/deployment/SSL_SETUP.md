# SSL/TLS setup for emebelpro.uz

Complete [DNS setup](./DNS_SETUP.md) first. The domain names must resolve to
the public endpoint that will answer the ACME challenge. The app itself listens
on `127.0.0.1:5000`; expose only the selected ingress on ports 80/443.

Choose **one** TLS termination design. The repository's
[domain setup guide](./DOMAIN_SETUP.md) contains the full Nginx bootstrap
configuration and the matching [Nginx sample](../../nginx/emebelpro.uz.conf)
and [Caddyfile](../../Caddyfile).

## Option A: Let's Encrypt with Nginx

Use this when Nginx runs on the EC2 host and directly receives public HTTP and
HTTPS traffic.

1. Allow inbound TCP 80 and 443 in the AWS security group and host firewall.
2. Install Nginx and Certbot using the supported packages for the host OS.
3. Configure the temporary HTTP-only ACME webroot virtual host described in
   [DOMAIN_SETUP.md](./DOMAIN_SETUP.md). Do not enable the final Nginx sample
   before the certificate files exist.
4. Request a certificate for both names after DNS resolves:

   ```sh
   sudo certbot certonly --webroot -w /var/www/certbot \
     -d emebelpro.uz -d www.emebelpro.uz \
     --email ADMIN_EMAIL --agree-tos --no-eff-email
   ```

5. Install the repository Nginx sample, run `sudo nginx -t`, reload Nginx, and
   verify renewal with `sudo certbot renew --dry-run`.

The certificate must cover every name in the Nginx `server_name`; if `www` is
not configured in DNS, omit it from the Nginx config and certificate request.
The sample forwards the original scheme and sanitizes `X-Forwarded-For` for
the app's one-proxy-hop trust setting. If a load balancer/CDN is also in the
path, review the entire forwarded-header chain before relying on client IPs.

### Staging Nginx

The staging host configuration is source-controlled in
[nginx/emebel-staging.conf](../../nginx/emebel-staging.conf) and installed by
the guarded staging deployment. It deliberately preserves the application's
security headers; do not hide or replace the app-generated Content Security
Policy, which includes the configured product-media upload origin.

## Option B: Caddy automatic HTTPS

Use Caddy instead of Nginx when Caddy is the public ingress. Install Caddy
using its official package instructions for the host OS, then install the
repository [Caddyfile](../../Caddyfile):

```sh
sudo install -m 0644 Caddyfile /etc/caddy/Caddyfile
sudo caddy validate --config /etc/caddy/Caddyfile
sudo systemctl enable --now caddy
```

Caddy obtains and renews certificates automatically when DNS is correct and
ports 80/443 are reachable. Do not run Nginx and Caddy on the same host ports.

## Option C: AWS Certificate Manager with an Application Load Balancer

Use ACM when an AWS Application Load Balancer terminates TLS:

1. Request a public certificate in the **same AWS Region as the ALB** for
   `emebelpro.uz` and any names actually served, such as `www.emebelpro.uz`.
2. Complete ACM DNS validation and wait for the certificate status to become
   `Issued`.
3. Attach it to the ALB HTTPS listener on port 443. Configure an HTTP listener
   on port 80 to redirect to HTTPS if desired.
4. Route the ALB target group to an ingress reachable from the ALB.

Important: the repository Compose stack binds the application to
`127.0.0.1:5000`, which an ALB cannot reach directly. Do not set the ALB target
to that loopback-only listener. Use a deliberately configured private ingress
or a reviewed host binding and security-group rule that permits traffic only
from the ALB security group. Do not expose PostgreSQL or Valkey.

## Verification

Check the public endpoints after deploying the chosen TLS configuration:

```sh
curl -fsS https://emebelpro.uz/api/health
curl -fsS https://emebelpro.uz/api/ready
```

`/api/health` checks liveness; `/api/ready` also depends on configured
services. In a browser, confirm the session cookie is `Secure`, `HttpOnly`,
and `SameSite=Lax`, and that login requests retain the session. See
[DOMAIN_SETUP.md](./DOMAIN_SETUP.md) for CORS, origin, and cookie checks.
