// TEMPLATE (storyblok-shopify-vercel-shop skill): Storefront token injection for WebMCP.
// Shopify's WebMCP script calls the storefront's Storefront API proxy (/api/<version>/graphql.json)
// without a token, and Shopify answers tokenless requests from the Online Store channel. A headless
// catalog is published to the Headless channel only, so those tools would see an empty store.
// This adds the PUBLIC Storefront token to such requests.
//
// proxy.ts: pass `request: await withPublicStorefrontToken(request)` into handleShopifyRoutes(...)
// (check the installed vercel/shop proxy.ts; the option names may differ between releases).
const STOREFRONT_ACCESS_TOKEN_HEADER = "X-Shopify-Storefront-Access-Token";

const STOREFRONT_PROXY_PATH = /^\/api\/[^/]+\/graphql\.json$/;

export async function withPublicStorefrontToken(request: Request): Promise<Request> {
  const token = process.env.NEXT_PUBLIC_SHOPIFY_STOREFRONT_ACCESS_TOKEN;
  if (
    !token ||
    request.method !== "POST" ||
    request.headers.has(STOREFRONT_ACCESS_TOKEN_HEADER) ||
    !STOREFRONT_PROXY_PATH.test(new URL(request.url).pathname)
  ) {
    return request;
  }
  const headers = new Headers(request.headers);
  headers.set(STOREFRONT_ACCESS_TOKEN_HEADER, token);
  return new Request(request.url, {
    body: await request.text(),
    headers,
    method: request.method,
    signal: request.signal,
  });
}
