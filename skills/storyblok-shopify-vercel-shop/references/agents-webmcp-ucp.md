# Agentic commerce: WebMCP and UCP

vercel/shop exposes Shopify's agent surfaces; this setup only has to make them work with a Headless-only catalog.

## Contents

- [WebMCP](#webmcp)
- [Storefront token injection](#storefront-token-injection)
- [UCP](#ucp)
- [Rules](#rules)

## WebMCP

- Turn on `shopConfig.shopify.webmcp.isEnabled` in `lib/config/index.ts`. Browsers that expose `navigator.modelContext` then get Shopify's in-page commerce tools (search, product details, cart, checkout) through Shopify's storefront script.
- The script calls the storefront's own Storefront API proxy (`POST /api/<version>/graphql.json`, handled by Hydrogen's handlers registered in `proxy.ts`).

## Storefront token injection

Problem: the WebMCP script sends those Storefront calls **without** an access token. Shopify answers tokenless requests from the **Online Store** channel, but this catalog is published to the **Headless** channel only, so the tools see no products.

Fix: in `proxy.ts`, before handing the request to `handleShopifyRoutes`, add the **public** Storefront token to tokenless `POST /api/*/graphql.json` requests ([template](../templates/lib/shopify/storefront/request.ts)):

```ts
const routeOptions = {
  request: await withPublicStorefrontToken(request),
  // …the template's other options (requestContext, routeTemplates, storefrontClient)
};
```

Only the public token (already in the browser bundle as `NEXT_PUBLIC_…`) is injected; requests that already carry a token are untouched. Verify by calling a WebMCP search tool (or POST a `products(first: 3)` query to `/api/<version>/graphql.json` without a token) and confirming Headless products come back.

## UCP

- `GET /.well-known/ucp` and `POST /api/ucp/mcp` (JSON-RPC, `tools/list`) pass through to Shopify; `proxy.ts` only forwards them.
- Every call needs `meta.ucp-agent.profile` (the calling agent's public UCP profile URL). Pass the shopper's `address_country` and `currency` in `context`.
- Product search and store questions (`ask_business`) go through Shopify's UCP MCP; don't add parallel search tools.
- Document the endpoints in `/llms.txt` ([markdown-mirrors.md](markdown-mirrors.md#llmstxt)).

## Rules

- Purchases always finish in Shopify checkout.
- Cart writes go through Hydrogen's handlers; never retry an uncertain cart mutation.
- If a pre-launch gate is on, it locks `/.well-known`, `/api/*`, `.md`, `/llms.txt`, and the sitemap too ([site-gate.md](site-gate.md)).
