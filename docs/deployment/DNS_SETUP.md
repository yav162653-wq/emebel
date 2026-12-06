# DNS setup for emebelpro.uz

This guide prepares DNS records only. Do not change records until the domain is
active and the intended AWS endpoint has a stable public address. Prefer an
Elastic IP for an EC2 host; an automatically assigned public IP may change
after a stop/start.

## 1. Confirm domain and DNS provider

Record the registrar, authoritative DNS provider, and nameservers currently
delegated for `emebelpro.uz`. If DNS is hosted in Route 53, make sure the
registrar delegates to the correct Route 53 hosted-zone nameservers. Do not
change nameservers unless the destination zone has been prepared with all
required records.

## 2. Add records

At the authoritative DNS provider, create:

| Type | Name | Value | TTL |
| --- | --- | --- | --- |
| A | `@` (or `emebelpro.uz`) | AWS Elastic IP | 300 seconds, if supported |
| CNAME | `www` | `emebelpro.uz` | 300 seconds, if supported |

If the provider does not allow a CNAME for `www`, use an A record with the
same Elastic IP. Do not add an AAAA record unless IPv6 is configured on the
host and its firewall. If using an AWS load balancer instead of a single EC2
IP, use the DNS provider's ALIAS/ANAME or Route 53 Alias record supported for
that endpoint; do not point an A record at a changing load-balancer IP.

The registrar, nameservers, and AWS address are deployment-specific and are
intentionally not filled in here.

## 3. Verify delegation and resolution

On Windows:

```powershell
nslookup -type=NS emebelpro.uz
nslookup emebelpro.uz
nslookup www.emebelpro.uz
```

On Linux/macOS:

```sh
dig +short NS emebelpro.uz
dig +short A emebelpro.uz
dig +short A www.emebelpro.uz
```

Both names should resolve to the intended host or endpoint before requesting
TLS certificates. If results differ between resolvers, check the
authoritative zone, nameserver delegation, stale AAAA records, and any DNSSEC
configuration before proceeding.

DNS changes may appear quickly, but caches and registrar/provider behavior
vary. A 300-second TTL does not guarantee global propagation within five
minutes. Continue with [SSL setup](./SSL_SETUP.md) only after public DNS
resolves correctly.
