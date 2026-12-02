# Optional pre-launch password gate

Locks the whole storefront behind one shared password until launch, controlled by environment variables. Use it **instead of** Shopify's Online Store password, which would block the headless checkout.

## Behavior

- `SITE_PASSWORD` set → gate on. Unset and redeploy → launched. `SITE_PASSWORD_SECRET` (optional) signs the unlock cookie; without it the key derives from the password, so changing the password signs everyone out.
- Locked HTML requests are rewritten to a small password page (`401`, `Cache-Control: private, no-store`). `.md` / `Accept: text/markdown` requests get a Markdown 401; `/api`, `/.well-known`, and agent routes get a JSON 401; other non-GET requests a plain 401. `/llms.txt` and sitemaps are locked too.
- Every response carries `X-Robots-Tag: noindex, nofollow` (set in `proxy.ts` and, for files the proxy skips, in `next.config.ts` `headers()` while `SITE_PASSWORD` is set).
- Unlock: `POST` the form to the gate route, validate with zod (`z.strictObject`), compare with an HMAC-based timing-safe check, delay failures (~750 ms), then set an HttpOnly, Secure cookie `<expiry>.<hmac-sha256>` valid for 30 days and 303-redirect to a same-origin return path only. A logout route clears it.

## Bypasses (must keep working while locked)

- The Storyblok webhook route, the Shopify webhook route, and the template's revalidate route (they authenticate their own callers).
- Static assets, icons, manifest, robots.txt, `/_next/static`, `/_vercel`.
- **Visual Editor**: requests with a valid signed `_storyblok_tk[...]` token (same check as the draft route) are allowed and receive the unlock cookie with `SameSite=None; Secure; Partitioned`, because the editor iframe is a cross-site context; a `SameSite=Lax` cookie would never be sent back.

## Implementation notes

- Implement the decision in `proxy.ts` before the template's request handling (it already runs on every matched path; make sure the matcher still matches `.md`, `/llms.txt`, sitemaps, and agent routes so they can be locked).
- Keep the gate page free of storefront data; it renders before Storyblok or Shopify are called.
- Cache warmers and uptime checks need to unlock first (POST the password, reuse the cookie) or use Vercel's protection-bypass header for deployment URLs.
