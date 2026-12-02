---
name: storyblok-shopify-vercel-shop
description: Set up a Storyblok-driven, headless Shopify storefront on Vercel's Next.js Shop template (vercel/shop). Storyblok owns pages, navigation, footer, help/legal docs, product/collection marketing, and UI microcopy (a labels datasource) with live Visual Editor preview; Shopify runs headless (Headless channel only) for catalog, cart, and checkout. Covers content-model sync scripts, Shopify picker fields, cache-tag revalidation via a signed webhook, Storyblok-to-Shopify policy sync, live shipping shortcodes, Markdown mirrors and llms.txt, WebMCP/UCP, and image CDN loaders. Use this whenever the user wants to add Storyblok (or "a CMS", "visual editing", "editor-managed pages") to a vercel/shop or Next.js + Shopify Hydrogen storefront, connect Storyblok and Shopify, pick Shopify products in Storyblok, or build a headless Shopify shop with Storyblok on Vercel, even if they don't name the template.
---

# Storyblok + headless Shopify on vercel/shop

Build a storefront where **Storyblok owns the experience** (every page, menu, doc, and piece of marketing copy), **Shopify owns commerce** (catalog, prices, availability, cart, checkout, shipping rates, policies at checkout), and **Next.js on Vercel** owns routing, caching, and the agent surfaces. The result: editors build pages in Storyblok's Visual Editor, products and prices stay live from Shopify, and checkout runs on Shopify.

This skill's files are in the directory this `SKILL.md` lives in (called `<skill>` below, e.g. `.agents/skills/storyblok-shopify-vercel-shop` or `.claude/skills/storyblok-shopify-vercel-shop`). `scripts/` are dependency-free Node scripts run from the storefront project root; `templates/` are starting points; `references/` hold the details for each step.

## Before you start

- **Read first, then write.** Read the project's `AGENTS.md`, the vercel/shop skills it ships (`build-shop`, `shopify-graphql-reference`), `node_modules/next/dist/docs/`, and `node_modules/@storyblok/react/dist/docs/reference.md`. The templates target vercel/shop 2026.11.x (Next.js 16.4 + `cacheComponents`, React 19.3, `@storyblok/react` 8.0); adapt them to what is installed instead of pasting them.
- **Toolchain**: the Node and pnpm versions vercel/shop pins (`.nvmrc`, `packageManager`; Node 26 / pnpm 12 for 2026.11.x). Scripts need Node 20+.
- **Credentials the user provides** (never ask them to paste secrets into chat; have them put values in `.env.local`):
  - Shopify: store domain, **public** Storefront token from the Headless channel, shop ID.
  - Storyblok: space ID and region, preview token, public token, and a personal access token (local scripts only, never deployed).
  - Optional Shopify Admin app (Dev Dashboard, client-credentials grant) for policy sync, shipping shortcodes, and the Shopify scripts.
- **Writes touch live systems.** Prefer `--dry-run`, show the user the diff, and never re-create stories or publish to the Online Store.

## Workflow

Work through the steps in order. Each ends with a checkpoint; don't move on until it passes. Commit at each checkpoint.

1. **Scaffold or adopt vercel/shop.** New project: use the `init-vercel-shop` skill or `pnpm create next-app@latest <dir> --example https://github.com/vercel/shop`, then connect Shopify env. Existing project: confirm it is vercel/shop-based (`.vercel-shop/template.json`, `lib/shopify/`, `proxy.ts`).
   Checkpoint: `pnpm dev` shows Shopify products; `pnpm check` passes.

2. **Shopify headless hygiene.** Products and collections on the Headless channel only; Online Store never password-protected (it breaks headless checkout); theme redirects to the storefront; checkout stays on Shopify. Run `node <skill>/scripts/shopify-headless-check.mjs`. Read [references/shopify-headless.md](references/shopify-headless.md).
   Checkpoint: the check exits 0 (or the user knowingly defers the Admin app).

3. **Storyblok content model.** Copy `<skill>/scripts/content-model.mjs` into the project (e.g. `scripts/storyblok/content-model.mjs`), trim or extend it with the user, then `node <skill>/scripts/storyblok-sync.mjs --model scripts/storyblok/content-model.mjs --dry-run`, review the diff, sync, and `--seed-missing` for a new space. Read [references/content-model.md](references/content-model.md).
   Checkpoint: components exist in Storyblok; `home` and `config` stories exist.

4. **Wire Storyblok into the app.** Fetch client with cache tags `storyblok` / `storyblok:<full_slug>` and dev/draft logic, block registry, home + catch-all routes, Visual Editor bridge (`StoryblokPreview` with a draft-gated Server Action), HTTPS dev (`next dev --experimental-https`), and the signed draft route. Templates in `templates/`; read [references/app-wiring.md](references/app-wiring.md).
   Checkpoint: `https://localhost:3000/` renders `home`; editing in the Visual Editor updates live; unknown slugs 404.

5. **Global layout from `site_config`, UI microcopy from labels.** Nav, header CTA, announcement bar, and footer read from the `config` story with fallbacks; `config` previews in the editor but never routes ([references/app-wiring.md](references/app-wiring.md#global-layout-from-site_config)). Buttons, empty/status states, aria labels, cart and error-page wording come from the `labels` datasource through cached `getLabels()` with a code default per key; sync the defaults with `storyblok-labels-sync.mjs --dry-run`, then without the flag. Read [references/labels-datasource.md](references/labels-datasource.md).
   Checkpoint: changing the nav in Storyblok changes the header; editing `cart.title` under Datasources → labels changes the bag title after a reload; a key missing in Storyblok renders its default.

6. **Shopify pickers.** Storyblok's Shopify app (`sb-shopify-v2`) installed in the space; picker fields use `storeDomain` (the store's permanent myshopify domain, not a renamed alias)/`limit`/`selectOnly`; values are `{ plugin, items }` but always parse with `parseShopifyHandles` (handle strings too), and fetch live data by handle. Product (`products/<handle>`) and collection (`collections/<handle>`) stories render inside the Shopify routes. See [references/content-model.md](references/content-model.md#shopify-picker-fields).
   Checkpoint: a product grid picked in Storyblok shows live Shopify prices.

7. **Docs, signed webhook, policy sync.** `doc_page` stories in `help/` and `legal/`; webhook route verifies HMAC-SHA1 `webhook-signature`, revalidates story tags (and `storyblok:datasource:<slug>` on datasource events), and syncs policy-mapped docs into Shopify. Register with `storyblok-webhook.mjs`, test with `storyblok-send-webhook.mjs`. Read [references/webhook-and-policies.md](references/webhook-and-policies.md).
   Checkpoint: signed test → 200, `--bad`/`--unsigned` → 401; publishing a story refreshes its page; saving a label refreshes it in production.

8. **Live Shopify data via shortcodes.** `{free_shipping_threshold}`, `{standard_shipping}`, `{express_shipping}`, `{shipping_countries}` resolved from Shopify's default delivery profile; never type rates into Storyblok. Read [references/shortcodes.md](references/shortcodes.md).
   Checkpoint: the announcement bar shows the real threshold; a typo stays visible as typed.

9. **Markdown mirrors + llms.txt for every block.** Every story at `<path>.md` / `Accept: text/markdown`; a new block is not done until the Markdown renderer handles it; `/llms.txt` and the sitemap list stories. Read [references/markdown-mirrors.md](references/markdown-mirrors.md).
   Checkpoint: `curl /index.md` and a doc page `.md` read well with live prices.

10. **WebMCP and UCP.** Enable WebMCP; inject the public Storefront token into tokenless Storefront proxy calls in `proxy.ts` so agent tools see the Headless catalog; UCP passes through to Shopify. Read [references/agents-webmcp-ucp.md](references/agents-webmcp-ucp.md).
    Checkpoint: a tokenless Storefront proxy query returns Headless products.

11. **Images.** Custom `next/image` loader: Storyblok Image Service (`/m/<w>x0/filters:quality(q)`) and Shopify CDN (`?width=`), no Vercel optimizer. Read [references/images.md](references/images.md).
    Checkpoint: image requests go to `a.storyblok.com/.../m/...` and `cdn.shopify.com/...?width=`, not `/_next/image`.

12. **Optional pre-launch gate.** `SITE_PASSWORD` locks pages, Markdown, and APIs with `noindex`, while webhooks and signed Visual Editor requests pass. Read [references/site-gate.md](references/site-gate.md).

13. **Deploy.** Env vars on Vercel (never the personal access token), declared in `.env.example` and `turbo.json`; push code before publishing content that needs it; then point the webhook, theme redirect, and Storyblok preview URL at the domain. Read [references/deploy.md](references/deploy.md).

## Rules that prevent most bugs

- Commerce facts (price, availability, currency, shipping) come from Shopify responses, never from Storyblok fields or picker caches.
- Never hard-code copy, menus, or links an editor should own; add a field to the model and sync it.
- Never hard-code UI microcopy or add one config field per string; use the labels datasource with code fallbacks.
- A block is done only when it has a schema, a registered component (with `editable` spread on its root), and a Markdown case.
- Changes to existing stories are read-modify-write that keep `_uid`s and publish only stories that were cleanly published.
- Keep secrets server-side: no `NEXT_PUBLIC_` prefix on tokens other than the public Storefront token, no secrets in logs or chat.

Read [references/gotchas.md](references/gotchas.md) before debugging anything odd (rate limits, draft cookies in dev, plugin versions, `.next` and worktree conflicts, Vercel commit authors).

## Scripts

Run from the project root (they read `.env.local`, then `.env`; `--root <dir>` overrides). All print usage with `--help` and exit cleanly when credentials are missing.

| Script | Purpose |
| --- | --- |
| `storyblok-sync.mjs` | Sync the content model with a per-component diff; `--dry-run`, `--seed-missing`, `--overwrite-stories` (dangerous), `--text-pickers`, `--delete-demo-components` |
| `storyblok-migrate-pickers.mjs` | Convert handle strings in picker fields to the plugin shape (read-modify-write, backups) |
| `storyblok-labels-sync.mjs` | Create the `labels` datasource and upsert code defaults (never overwrites editor changes without `--force`); `--dry-run`, `--dimension de`, `--translations` |
| `storyblok-webhook.mjs` | Create/update the signed webhook (story + datasource events); `--list`, `--dry-run` |
| `storyblok-send-webhook.mjs` | Send a signed (or `--bad`/`--unsigned`) test webhook; `--datasource labels` for a label edit |
| `shopify-headless-check.mjs` | Report Online Store vs Headless publication; `--unpublish-online-store`, `--publish-headless` |
| `shopify-theme-redirect.mjs` | Write the Online Store → storefront redirect block into the live theme |
| `content-model.mjs` | Default, editable content model and seed stories |
