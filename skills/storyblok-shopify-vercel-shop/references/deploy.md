# Deploy checklist (Vercel)

## Environment variables (Vercel project → Settings → Environment Variables)

| Variable | Scope | Notes |
| --- | --- | --- |
| `NEXT_PUBLIC_SHOPIFY_STORE_DOMAIN`, `NEXT_PUBLIC_SHOPIFY_STOREFRONT_ACCESS_TOKEN`, `NEXT_PUBLIC_SHOPIFY_SHOP_ID` | all | required |
| `STORYBLOK_PREVIEW_TOKEN`, `STORYBLOK_PUBLIC_TOKEN` | all | required |
| `STORYBLOK_REGION`, `STORYBLOK_SPACE_ID` | all | region and editor-token check |
| `STORYBLOK_WEBHOOK_SECRET` | production (+ preview if tested) | must match the Storyblok webhook |
| `SHOPIFY_ADMIN_CLIENT_ID`, `SHOPIFY_ADMIN_CLIENT_SECRET` | production | policy sync, shipping shortcodes |
| `REVALIDATE_SECRET` | production | template revalidate route (shipping cache refresh) |
| `SITE_PASSWORD`, `SITE_PASSWORD_SECRET` | optional | pre-launch gate |
| `STORYBLOK_PERSONAL_ACCESS_TOKEN` | **never** | local scripts only |

Every variable also needs a commented row in `.env.example` and an entry in `turbo.json` `globalEnv` (vercel/shop uses Turborepo strict env mode, which hides undeclared variables).

## Order of operations

1. `pnpm check` (lint, format, typecheck) and `pnpm build` pass locally. Run the build in a separate `git worktree` with its own `pnpm install` if a dev server is running.
2. **Push code before publishing content that needs it.** A published story that uses a new component renders the fallback (invisible in production) until the code that renders it is deployed. Deploy first, then sync the schema and publish.
3. Commits must be authored by an account linked to the Vercel project (Git author email), or Vercel blocks the deployment.
4. After the first production deploy, or whenever the domain changes:
   - `node <skill>/scripts/storyblok-webhook.mjs https://<domain>` (secret set on Vercel first).
   - `node <skill>/scripts/shopify-theme-redirect.mjs https://<domain>`.
   - Storyblok → Settings → Visual Editor: add preview URL `https://<domain>/api/storyblok/draft?slug=` (keep `https://localhost:3000/` for local).
   - Set `shopConfig.site.url` / the template's site URL env to the production domain (canonical URLs, Markdown links, policy links).
5. `node <skill>/scripts/shopify-headless-check.mjs` exits 0.
6. Smoke test: home, a content page, a product page with Storyblok editorial, a collection page, `/help/shipping` (shortcodes resolved), `.md` mirrors, `/llms.txt`, `/sitemap.xml`, add to cart → Shopify checkout loads (not a password page).
7. Publish a story in Storyblok and confirm the page updates (webhook log in Storyblok shows 200).
8. Optional: warm caches by fetching every sitemap URL (and `.md` mirrors) after deploys.

## Keep private

- Keep Vercel Deployment Protection on so preview deployments stay private.
- Never commit `.env*`, `.cache/`, or screenshots of admin screens with tokens.
