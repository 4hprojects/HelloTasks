# Domain and Cloudflare Setup

HelloTasks uses `hellotasks.online` managed through Cloudflare.

## DNS Records

Add these records in Cloudflare DNS after the custom domain is added to the HelloDeploy project. HelloDeploy shows the DNS target and a verification record:

| Type | Name | Value | Proxy |
|---|---|---|---|
| A / CNAME | `@` | HelloDeploy server (as shown in the project's domain settings) | Proxied (orange cloud) |
| CNAME | `www` | `hellotasks.online` | Proxied |

Check the HelloDeploy project's **Domains** panel for the exact target and verification values.

## SSL / TLS

1. In Cloudflare → **SSL/TLS**, set mode to **Full**.
2. Enable **HSTS** only after the first successful login test on the live domain.

## Redirect Rules

Enable **Always Use HTTPS** under SSL/TLS → Edge Certificates.

In Cloudflare → **Rules → Redirect Rules**, add:
- `www.hellotasks.online` → `https://hellotasks.online` (301 permanent)

## Cloudflare Turnstile

1. Go to Cloudflare Dashboard → **Turnstile**.
2. Click **Add Site**.
3. Name: `HelloTasks`, Domain: `hellotasks.online`, Widget Type: **Managed**.
4. Copy **Site Key** → `CLOUDFLARE_TURNSTILE_SITE_KEY` in the HelloDeploy project secrets.
5. Copy **Secret Key** → `CLOUDFLARE_TURNSTILE_SECRET_KEY` in the HelloDeploy project secrets.
6. Under the widget's **Hostname Management**, make sure `hellotasks.online` is listed. Locally, Turnstile shows error 110200 for `localhost`.

## Security Settings (Recommended)

In Cloudflare → **Security**:

- Security Level: Medium
- Bot Fight Mode: On
- Challenge Passage: 30 minutes
