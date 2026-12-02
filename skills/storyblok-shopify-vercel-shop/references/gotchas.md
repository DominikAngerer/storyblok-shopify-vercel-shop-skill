# Gotchas

Hard-won lessons from building a production Storyblok + headless Shopify storefront on vercel/shop.

## Storyblok

- **MAPI rate limits.** The Management API allows about 3 requests per second on most plans. Throttle (≈350 ms between calls) and back off on 429. Bulk story loops take minutes; don't parallelize them.
- **Read-modify-write, keep `_uid`s.** Change existing story content by fetching it, editing the tree in place, and saving. Re-creating a story or regenerating `_uid`s breaks Visual Editor selection and loses editor work.
- **Never re-create stories over editor content.** Seeding is for empty spaces. Scripts must not create, overwrite, or delete stories without an explicit flag (`--overwrite-stories`), a printed list of affected slugs, and a pause to abort.
- **Publish only cleanly published stories.** If a story has `unpublished_changes`, publishing it from a script ships the editor's pending drafts. Save as draft instead.
- **Component sync is authoritative.** Pushing a schema replaces it; fields added only in the UI disappear from the editor. Read the dry-run diff (`-field`) first.
- **Shopify plugin V2 vs legacy.** `sb-shopify-v2` takes `storeDomain`/`limit`/`selectOnly` (`product`|`collection`); legacy `sb-shopify` takes `endpoint`/`token`/`limit`/`selectOnly` (`product`|`category`). A plugin that isn't installed makes MAPI reject the component with 422 "not available in this space". Values are `{ plugin, items }`, but old content and text fields hold comma-separated handles: always parse with `parseShopifyHandles`.
- **Picker `storeDomain` must be the permanent myshopify domain.** Shopify gives every store a permanent `*.myshopify.com` domain (Admin API `shop.myshopifyDomain`); a renamed store's `<brand>.myshopify.com` is only an alias. The Storyblok Shopify app links the space by the permanent one, so a picker set to the alias shows "Plugin could not be initialized" and its token request returns 401. The Storefront API accepts both, so `NEXT_PUBLIC_SHOPIFY_STORE_DOMAIN` can stay the alias; `storyblok-sync.mjs` reads the permanent domain for picker fields.
- **Picker items only resolve for products published to the token's channel.** Seed scripts resolving handles through the Storefront API won't find items that aren't on the Headless channel yet.
- **Draft cookie and SameSite in dev.** Next.js sets the draft-mode cookie `SameSite=Lax` in development, so the cross-site Visual Editor iframe never sends it. Make dev always read drafts instead of relying on draft mode locally.
- **The Visual Editor needs HTTPS**, also locally (`next dev --experimental-https` + mkcert).
- **`renderContent` / live-edit Server Actions are public.** Validate input and refuse outside dev/draft mode.
- **Build time has no draft mode.** `generateStaticParams`, sitemap, and `llms.txt` must read published stories only, and the catch-all needs a placeholder param when Storyblok returns nothing.
- **Datasource entries are not versioned.** No draft/published state and no `version` parameter: an editor's save is live for every token at once, and the Visual Editor doesn't live-preview labels. The webhook action is `entries_updated`/`entries_deleted` (not `published`) with `datasource_slug`, so a route that only handles story payloads silently ignores label edits.
- **Region hosts differ.** EU: `api.storyblok.com` (CDN) / `mapi.storyblok.com` (MAPI); US: `api-us.storyblok.com`; others `api-<region>.storyblok.com`. Asset hosts differ too (`a.storyblok.com`, `a-us.storyblok.com`, …); add them to `remotePatterns`.

## Shopify

- **Never password-protect the Online Store.** It blocks the headless checkout. Use a storefront-side gate.
- **Publish to Headless only.** Items on the Online Store are visible on the Shopify theme and to tokenless Storefront calls.
- **WebMCP calls are tokenless** → answered from the Online Store channel → empty catalog for a Headless-only store. Inject the public token in `proxy.ts`.
- **Delivery profiles have no webhook** and nested zone queries exceed the 1000-point cost limit; query the default profile alone and cache for hours.
- **Policies live on Shopify's domain**: make links in synced policy HTML absolute.
- **Admin token cache**: after changing an Admin app's scopes, delete the cached token so the next exchange picks up the new scopes.
- **Search & Discovery** must be configured before collection filters appear.

## Next.js / tooling

- **One `next` process per `.next` directory.** A `next build` while `next dev` runs (or two dev servers) corrupts the cache. Build in a separate `git worktree`.
- **Never share `node_modules` between worktrees** (no symlinks): run `pnpm install` in each worktree, or builds resolve the wrong package copies.
- **Markdown mirror route handlers must render at request time on Vercel.** A `GET` handler opted into on-demand prerendering with `generateStaticParams() { return [] }` runs two passes on first request; on Vercel the second pass can miss the `"use cache: remote"` entries the first just wrote, and the route returns 500 (`Unexpected cache miss after cache warming phase`, `used IO that was not cached`, or `"use cache" called after prerender ended`). It works locally, where the cache is in memory. Drop that `generateStaticParams` and start the handler with `await connection()`; keep the data reads in cached `get*` functions. vercel/shop's own `/md/products/[handle]` and `/md/collections/[handle]` use the same pattern; patch them too.
- **Catch-all 404s answer `200` with Cache Components.** The prerendered shell streams first, so `notFound()` inside `Suspense` cannot change the status (Next caches the result, so often only the first hit shows `200`). Check unknown slugs in `proxy.ts` against the Storyblok Links API (in-memory, 60 s, fail open) and rewrite to `/_not-found` with `status: 404`; `"use cache"` has no effect in Proxy. Skip previews (`_storyblok*` params, `__prerender_bypass`, dev), and keep the app-route list in sync with `app/` or new routes 404. `/products/<handle>` and `/collections/<handle>` need the same check against Storefront API handles (allow virtual `/collections/all`; skip while Shopify not-found redirects are on) ([app-wiring](app-wiring.md#real-404-status-for-unknown-content-paths)).
- **This is a newer Next.js than model training data.** Read `node_modules/next/dist/docs/` before changing caching, routing, or draft mode; `cacheComponents` changes how `use cache`, `generateStaticParams`, and Suspense behave.
- **Every env var is declared** in `.env.example` and `turbo.json` `globalEnv`, or Turborepo strict mode hides it on Vercel.

## Deploying

- **Commit author must be linked to the Vercel project**, or the deployment is blocked.
- **Push code before publishing content that needs it.** Otherwise the webhook revalidates pages that render the new blocks as the (invisible) fallback.
- **Point integrations at the final domain** when it changes: Storyblok webhook, Shopify theme redirect, Storyblok preview URL, site URL config.
