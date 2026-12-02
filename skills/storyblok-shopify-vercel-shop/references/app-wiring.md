# Wiring Storyblok into vercel/shop

Templates live in [../templates/](../templates/). They were written against vercel/shop 2026.11.x (Next.js 16.4 with `cacheComponents: true`, React 19.3, `@storyblok/react` 8.0). Before applying any of them:

1. Read the project's `AGENTS.md` (owners, invariants, `lib/` layout, code style) and the `build-shop` skill if installed.
2. Read the installed docs: `node_modules/next/dist/docs/` (caching, `use cache`, draft mode, `generateStaticParams`) and `node_modules/@storyblok/react/dist/docs/reference.md` (`defineStoryblokBlocks`, `StoryblokPreview`).
3. Adapt names, imports, and directives to what is installed. Don't copy blindly.

## Contents

- [Install and env](#install-and-env)
- [File map](#file-map)
- [Fetch client and caching](#fetch-client-and-caching)
- [Registry and block components](#registry-and-block-components)
- [Routes: home and catch-all](#routes-home-and-catch-all)
- [Real 404 status for unknown content paths](#real-404-status-for-unknown-content-paths)
- [Visual Editor: bridge, HTTPS dev, draft route](#visual-editor-bridge-https-dev-draft-route)
- [Global layout from site_config](#global-layout-from-site_config)
- [UI microcopy from the labels datasource](#ui-microcopy-from-the-labels-datasource)
- [Product and collection pages](#product-and-collection-pages)
- [Shopify pickers in components](#shopify-pickers-in-components)

## Install and env

```sh
pnpm add @storyblok/react zod   # zod is already in vercel/shop
```

`.env.local` (and `.env.example` with placeholders; vercel/shop also requires each var in `turbo.json` `globalEnv`):

```sh
STORYBLOK_PREVIEW_TOKEN=     # draft reads: local dev and Visual Editor draft mode
STORYBLOK_PUBLIC_TOKEN=      # published reads in production (falls back to the preview token)
STORYBLOK_REGION=eu          # eu | us | ca | ap | cn
STORYBLOK_SPACE_ID=          # rejects Visual Editor tokens signed for another space
STORYBLOK_WEBHOOK_SECRET=    # signed webhook
STORYBLOK_PERSONAL_ACCESS_TOKEN=  # LOCAL ONLY, for scripts; never set it on Vercel
```

## File map

| Template | Purpose |
| --- | --- |
| `lib/storyblok/server.ts` | CDN fetch, `getStory`/`getStories` with cache tags, draft logic, `getConfig`, product/collection story lookups |
| `lib/labels/index.ts`, `types.ts`, `server.ts` | UI microcopy: `LABEL_DEFAULTS`, `label`/`plural`/`pickLabels`, cached `getLabels(dimension?)` |
| `lib/storyblok/index.ts` | `isRoutableStorySlug`, `storyPath`, `resolveLink`, `parseShopifyHandles`, asset helpers |
| `lib/storyblok/types.ts` | `BlokProps`, `StoryblokBlok`, asset/link/picker types; one interface per component |
| `lib/storyblok/request.ts` | Visual Editor signed-token check, catch-all path and preview checks for `proxy.ts` |
| `lib/storyblok/links/request.ts` | Published routable slugs from the Links API, in-memory for the Proxy 404 check |
| `lib/proxy/request.ts` | `createProxyCache`: in-memory stale-while-revalidate cache shared by the Proxy 404 checks |
| `lib/shopify/handles/request.ts`, `lib/shopify/operations/handles/server.ts` | Product and collection handles from the Storefront API for the Proxy 404 check |
| `lib/storyblok/metadata.ts` | `buildStoryMetadata` from SEO fields (shortcodes resolved) |
| `lib/storyblok/action.ts` | Server Action that re-renders live edits (draft-gated) |
| `components/storyblok/registry.tsx` | `defineStoryblokBlocks` map + fallback |
| `components/storyblok/story.tsx` | `StoryblokStory`: bridge in preview, plain RSC otherwise |
| `components/storyblok/fallback.tsx` | visible only in draft for unregistered blocks |
| `components/storyblok/content-types/page.tsx`, `sections/rich-text.tsx` | examples |
| `app/page.tsx`, `app/[...slug]/page.tsx` | home + catch-all |
| `app/api/storyblok/draft/route.ts`, `webhook/route.ts` | preview entry, signed webhook |

## Fetch client and caching

- Call the Content Delivery API (`/v2/cdn/stories/<slug>`) with `fetch(..., { cache: "no-store" })`; caching belongs to Next.js `use cache` wrappers, following vercel/shop's "Shopify fetches, Next.js caches" split (`fetch*` uncached, `get*` cached).
- Tag every cached read `storyblok` and `storyblok:<full_slug>` (datasources: `storyblok:datasource:<slug>`); the webhook revalidates exactly those. Add them to `lib/cache-tags`.
- `cacheLife("max")`: content changes only through the webhook.
- **Draft logic**: `NODE_ENV=development` always reads `version=draft` with the preview token (Next's draft cookie is `SameSite=Lax` in dev, so the cross-site Visual Editor iframe never sends it). In production, `draftMode().isEnabled` (set by the signed draft route) switches to draft; Next.js re-executes the cached scope per request in draft mode without storing it.
- Listings for `generateStaticParams`, sitemap, and `llms.txt` read **published** only (no draft mode at build time).

## Registry and block components

- `defineStoryblokBlocks(() => ({ components: { <technical_name>: Component }, fallback }))` returns `StoryblokBlock`. Keys are Storyblok technical names.
- Every block component receives `{ block, editable }`; spread `editable` on the root element so the Visual Editor can outline and select it.
- Server Components by default. Push `"use client"` to leaf files (`*-client.tsx`), keep LCP content (headline, first image) in the server output, and honor `prefers-reduced-motion` in motion.
- Reuse the template's layout primitives (`Container`, `Sections`, `Page`, `components/ui/*`) and its spacing rules. Use `next/image` with the template's `sizes` convention and reserved dimensions (Storyblok URLs encode width×height; see `getAssetDimensions`).
- Product data in sections (product grid, hero product card, nav products) comes from the template's cached Shopify `get*` functions, streamed inside small Suspense boundaries with matching skeletons.

## Routes: home and catch-all

- `app/page.tsx` renders story `home` inside `Suspense` (vercel/shop keeps a static shell; don't opt out with `instant = false`).
- `app/[...slug]/page.tsx` renders every routable story. App routes (`/products`, `/collections`, `/search`, `/cart`, `/account`, `/api`, `/policies`, …) take precedence over the catch-all.
- `isRoutableStorySlug` excludes `config`, `products/*`, `collections/*` (and any other folders you attach to app routes, such as `search-promotions/*`).
- With `cacheComponents`, `generateStaticParams` must return at least one entry: return a placeholder that 404s when Storyblok is empty or unreachable during build.
- Metadata: `seo_title`/`seo_description` (fall back to `title`/`intro`/story name), resolved through shortcodes, using the template's `lib/seo` helpers for canonical and Open Graph.
- Real 404 status: see the next section; without it unknown URLs answer `200` with the 404 page (a soft 404).
- Error pages: `not-found.tsx` and `error.tsx` read their wording from labels (`error.404.*`, `error.500.*`). Error boundaries are client components: fetch the strings through a small argument-less Server Action that calls `getLabels()`.

## Real 404 status for unknown content paths

With `cacheComponents`, the catch-all sends its prerendered shell (status `200`) before the `notFound()` inside `Suspense` runs, so an unknown slug renders the 404 page with `200`. Next's documented fix (`node_modules/next/dist/docs/.../loading.md`, "Status codes") is to check the slug in Proxy:

- [`lib/proxy/request.ts`](../templates/lib/proxy/request.ts): `createProxyCache({ freshMs, load, maxStaleMs, retryMs })` returns a reader that keeps the loaded value in module memory, serves it stale while a background refresh runs (`event.waitUntil`), throttles retries after a failure, and returns `null` when nothing usable is cached (fail open).
- [`lib/storyblok/links/request.ts`](../templates/lib/storyblok/links/request.ts): `getRoutableStorySlugs()` reads `/v2/cdn/links?version=published&per_page=1000` (paginated by the `total` header), keeps published non-folder entries that pass `isRoutableStorySlug`, and holds them in module memory: fresh for 60 s, then served stale while a background refresh runs (`event.waitUntil`), for at most 10 min; a cold instance awaits one fetch (2 s timeout). Any error returns `null` and the request goes through as before (fail open).
- Shopify routes have the same problem: `/products/<handle>` and `/collections/<handle>` call `notFound()` inside `Suspense`. [`lib/shopify/operations/handles/server.ts`](../templates/lib/shopify/operations/handles/server.ts) pages `products(first: 250)` and `collections(first: 250)` by cursor with `@inContext` (handles only, one shared 2 s `AbortSignal`), and [`lib/shopify/handles/request.ts`](../templates/lib/shopify/handles/request.ts) caches both sets with `createProxyCache` (same 60 s / 10 min / 10 s) and maps a GET/HEAD path of exactly `/products/<h>` or `/collections/<h>` to a decoded, lowercased handle (Shopify resolves collection handles case-insensitively, so lowercasing never 404s a page that renders). Allow virtual handles with no Storefront equivalent (the template's `/collections/all`: export `ALL_PRODUCTS_HANDLE` from universal `lib/collections/index.ts` so Proxy does not import cached server code), and skip the check while `shopConfig.redirects.shopifyNotFound` is on, because `not-found.tsx` resolves Shopify URL redirects for renamed handles. `/products/<h>/opengraph-image` has two segments and is never checked; it renders the brand card for unknown handles.
- [`lib/storyblok/request.ts`](../templates/lib/storyblok/request.ts): `getCatchAllStorySlug()` returns the slug only for GET/HEAD paths no other app route serves (keep `APP_ROUTE_PATTERNS` in sync with `app/`; skip static files, metadata images such as `/products/<handle>/opengraph-image`, and plugin rewrites such as BotID's UUID path). `isStoryblokPreviewRequest()` skips local dev, `/api/storyblok/draft`, any `_storyblok*` query param, and the draft-mode cookie `__prerender_bypass`, so unpublished stories still open in the Visual Editor.
- In `proxy.ts`, after the site gate and Shopify's handlers, and only when the request is not rewritten to a Markdown mirror (those already answer 404 themselves):

```ts
// Prerendered from app/not-found.tsx; rewriting here sends a real 404 before the catch-all streams a 200 shell.
const NOT_FOUND_PATH = "/_not-found";

async function isMissingStory(request: NextRequest, event: NextFetchEvent): Promise<boolean> {
  const slug = getCatchAllStorySlug(request);
  if (slug === null || isStoryblokPreviewRequest(request)) return false;
  const slugs = await getRoutableStorySlugs({ waitUntil: (promise) => event.waitUntil(promise) });
  return slugs !== null && !slugs.has(normalizeStorySlug(slug));
}

// Shopify's not-found redirects run in app/not-found.tsx, so a renamed handle must still reach it.
async function isMissingShopifyResource(request: NextRequest, event: NextFetchEvent): Promise<boolean> {
  if (shopConfig.redirects.shopifyNotFound.isEnabled) return false;
  const resource = getShopifyResourceHandle(request);
  if (resource === null || isStoryblokPreviewRequest(request)) return false;
  if (resource.kind === "collections" && resource.handle === ALL_PRODUCTS_HANDLE) return false;
  const handles = await getRoutableShopifyHandles({ waitUntil: (promise) => event.waitUntil(promise) });
  return handles !== null && !handles[resource.kind].has(resource.handle);
}

// in the request handler (proxy receives (request, event)):
if ((await isMissingStory(request, event)) || (await isMissingShopifyResource(request, event))) {
  return NextResponse.rewrite(new URL(NOT_FOUND_PATH, request.url), { request: { headers }, status: 404 });
}
```

The rewrite renders the branded `not-found.tsx` (labels, `noindex`) with status `404`. Staleness: a newly published story can 404 for up to 60 s, and a newly unpublished one keeps `200` for up to 60 s; the webhook cannot purge Proxy memory. Run the gate first so locked visitors get `401`, never a 404 that reveals which pages exist. The same TTL applies to Shopify: a product newly published to the Headless channel can 404 for up to 60 s, and an archived or unpublished one keeps rendering the in-page 404 with `200` until the set refreshes. Archived products and those not on the Headless channel are absent from `products`, so they 404.

Verify on a production build (`next start`; dev skips the check): known stories `200`, `/does-not-exist` and `/help/nope` `404` with the branded page, `/does-not-exist.md` `404`, `?_storyblok=1` or the draft cookie `200`; a real product and collection `200`, `/products/nope` and `/collections/nope` `404` with the branded page, `/collections/all` `200`, `/products/nope.md` `404`, and a product's `opengraph-image` `200`.

## Visual Editor: bridge, HTTPS dev, draft route

- `StoryblokPreview` from `@storyblok/react/rsc` takes the story and a **Server Action** `renderContent`. It re-renders on the server on every edit. Mount it only when `isStoryblokPreview()`; published pages render `StoryblokBlock` directly (no bridge JS).
- `renderContent` is a public endpoint: validate the payload with zod and throw unless dev or draft mode.
- When a route renders a story in several places (e.g. product page: editorial band below Shopify's buy box), give each region its own `StoryblokPreview` with a bound action that renders one part (`root`, `body`, or `blok:<uid>`).
- Local dev: the Visual Editor needs HTTPS. Add `"dev:https": "next dev --experimental-https"` (install mkcert once: `brew install mkcert && mkcert -install`). Storyblok preview URL **Local**: `https://localhost:3000/`.
- Production: preview URL `https://<domain>/api/storyblok/draft?slug=`. The draft route verifies `_storyblok_tk[space_id|timestamp|token]` (`sha1(space_id:preview_token:timestamp)`, max age 1 h, timing-safe compare), enables draft mode, and redirects to `storyPath(slug)` keeping the `_storyblok*` params.
- Set each folder's preview path in Storyblok so `products/<handle>` opens `/products/<handle>` (it does by default since `storyPath` maps full slugs 1:1).

## Global layout from site_config

- One story `config` (content type `site_config`) holds the structured global settings: announcement, nav, header CTA, footer, cart upsell collection. `getConfig()` reads it with the same cache tags. Short UI wording (cart title, empty bag, error pages, button text) comes from labels, not from `config` fields.
- Nav and footer components in `components/nav` / `components/footer` read it server-side and map blocks to plain props (`toNavItems`, `toNavLink`), with a minimal fallback when the story is missing.
- `nav_products` renders a product menu with live Shopify titles/prices; stream each panel in its own Suspense leaf so Shopify reads never block the header.
- Resolve shortcodes in the announcement bar.
- Register `site_config` with a preview component (nav + footer rendered standalone) so editors see global chrome live when they open `config`; the catch-all 404s it outside preview.
- If Storyblok owns navigation, don't use the vercel/shop `enable-shopify-menus` skill.

## UI microcopy from the labels datasource

Every string the template hard-codes in its UI (`Add to bag`, `Your bag`, `Sold out`, `Remove`, aria labels, empty and error states) moves to the `labels` datasource with a code default. Details in [labels-datasource.md](labels-datasource.md).

- `getLabels(dimension?)` once per Server Component tree that needs it (cached, tag `storyblok:datasource:labels`); `label(labels, key, vars)` and `plural(...)` to render.
- Client components receive plain strings as props (`pickLabels` for a subset); no label fetching in the browser.
- Find literal UI strings area by area (JSX text, `aria-label`, `placeholder`, `title`, toast messages in `components/` and `app/`), replace them with `label()`, add each key to `LABEL_DEFAULTS`, and run `storyblok-labels-sync.mjs`.

## Product and collection pages

- Product route (`/products/[handle]`): Shopify renders the buy box (price, variants, availability, add to cart). Below it, render `products/<handle>` from Storyblok (`getProductStory`) inside its own Suspense boundary. Missing story = no editorial band, never an error.
- Collection route: `collections/<handle>` story supplies hero copy (headline overrides the title), SEO, promo tiles placed into the first page of the grid at `position`, and body sections below. Shopify supplies products, filters, sorting, pagination.
- Prefer the slug = handle convention; the picker field (`product`/`collection`) documents the link and is the fallback check.

## Shopify pickers in components

```ts
const [collection] = parseShopifyHandles(block.collection);
const handles = parseShopifyHandles(block.products);
// then: getProduct({ handle }) / getCollectionResults({ handle }) from the template's cached lib/<domain>/server.ts
```

Never render a price, title, or image cached inside the picker value; it is stale the moment Shopify changes.
