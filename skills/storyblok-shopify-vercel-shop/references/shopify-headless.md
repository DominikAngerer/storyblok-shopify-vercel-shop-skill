# Shopify headless hygiene

Shopify runs commerce only: catalog, prices, availability, cart, checkout, customer accounts, policies, and shipping rates. The storefront (Next.js on Vercel) renders everything a shopper sees until checkout, which stays on Shopify's domain.

## Contents

- [Credentials](#credentials)
- [Sales channels](#sales-channels)
- [Online Store: redirect only, never password-protected](#online-store-redirect-only-never-password-protected)
- [Checkout and payments](#checkout-and-payments)
- [Search and filters](#search-and-filters)

## Credentials

| Credential | Where | Env var | Used for |
| --- | --- | --- | --- |
| Public Storefront API token | Shopify admin → Settings → Apps and sales channels → **Headless** → create a storefront → Storefront API | `NEXT_PUBLIC_SHOPIFY_STOREFRONT_ACCESS_TOKEN` | Every storefront read, cart, WebMCP token injection, picker resolution in scripts |
| Store domain | `<your-store>.myshopify.com` | `NEXT_PUBLIC_SHOPIFY_STORE_DOMAIN` | All Shopify calls |
| Shop ID | Number in `gid://shopify/Shop/<id>` or `https://shopify.com/<id>/account` | `NEXT_PUBLIC_SHOPIFY_SHOP_ID` | Template analytics/accounts |
| Admin app (optional) | Shopify **Dev Dashboard** → create app → install on the store → client ID + secret (client-credentials grant) | `SHOPIFY_ADMIN_CLIENT_ID`, `SHOPIFY_ADMIN_CLIENT_SECRET` | Policy sync, shipping shortcodes, the headless-check and theme-redirect scripts |

Use the **public** Storefront token (header `X-Shopify-Storefront-Access-Token`), not a private Headless token and not an Admin token. The vercel/shop `init-vercel-shop` skill's `references/storefront-token.md` shows how to reuse or create one with Shopify CLI.

Admin scopes depend on what you enable. Typical set (confirm each against Shopify's docs or the Shopify AI Toolkit before requesting):

- Policy sync: `read_legal_policies`, `write_legal_policies`
- Shipping shortcodes: `read_shipping`
- Headless check / publishing: `read_products`, `read_publications`, `write_publications`
- Theme redirect: `read_themes`, `write_themes`

The Admin secret is server-only: never prefix it with `NEXT_PUBLIC_`, never log it. Exchange it for a token on demand (`POST https://<shop>/admin/oauth/access_token` with `grant_type=client_credentials`) and cache the token until shortly before it expires.

## Sales channels

- Publish every product and collection to the **Headless** channel only.
- Never publish catalog items to the **Online Store** channel. Anything published there is visible on the Shopify-hosted theme and in tokenless Storefront API calls.
- Check with `node <skill>/scripts/shopify-headless-check.mjs`; fix with `--unpublish-online-store` and `--publish-headless` (both support `--dry-run`).
- Any seeding script you write should look up the Headless publication by name and refuse to publish if the lookup resolves to the Online Store.

## Online Store: redirect only, never password-protected

The Online Store still exists, because cart, checkout, account, and policy pages are served from it. Two rules:

1. **Never enable Online Store password protection** ("Preferences → Password protection"). It blocks the headless checkout. For a pre-launch lock, use the storefront's own gate ([site-gate.md](site-gate.md)).
2. **Redirect the theme to the headless site.** `node <skill>/scripts/shopify-theme-redirect.mjs https://<site> --dry-run`, then without `--dry-run`. It writes a marked block into `layout/theme.liquid` that redirects every path except `cart`, `checkout(s)`, `account`, `customer_authentication`, `policies`, `apps`, `services`, `tools`, `password`, adds `noindex`, and skips the theme editor (`request.design_mode`). Re-run it whenever the production domain changes.

## Checkout and payments

- Checkout runs on Shopify; the storefront's cart hands off to `checkoutUrl`. Never rebuild checkout.
- Shopify Payments (or another payment provider) must be activated by the merchant before real orders. Test with Shopify's test mode / Bogus gateway first.
- Customer accounts are opt-in in vercel/shop (`shopConfig.auth.isEnabled`). Leave them off unless asked.

## Search and filters

Shopify search and collection filters come from Shopify. Collection filters (size, color, price, availability) only appear after the merchant configures them in the **Search & Discovery** app. Keep Shopify's ranking untouched; editor-owned promotions on top of results are a Storyblok pattern ([content-model.md](content-model.md#optional-extensions)).
