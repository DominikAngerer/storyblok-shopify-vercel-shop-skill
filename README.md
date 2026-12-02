# storyblok-shopify-vercel-shop

An [Agent Skill](https://agentskills.io) that teaches coding agents (Claude Code, Codex, Cursor, v0, and others) to build a **Storyblok-driven, headless Shopify storefront** on Vercel's Next.js Shop template, [vercel/shop](https://github.com/vercel/shop).

## What it builds

| Owner | Owns |
| --- | --- |
| **Storyblok** | Every page and section, navigation, announcement bar, footer, help and legal docs, product-page editorial, collection-page marketing (live Visual Editor preview), and UI microcopy such as buttons, empty states, and error texts (a labels datasource) |
| **Shopify** (headless) | Catalog, prices, availability, cart, checkout, shipping rates, the policies shown at checkout |
| **Next.js on Vercel** | Routing, caching with tag-based revalidation, Markdown mirrors, `/llms.txt`, sitemap, image loading |

Features the skill walks an agent through:

- Storyblok content model as code, synced with a diffing, dry-run-first script (pages, global `site_config`, product and collection content, help/legal docs, sections, Shopify picker fields)
- Storyblok fetch client with cache tags, draft mode, the Visual Editor bridge (`@storyblok/react` RSC preview), HTTPS dev, and a signed preview route
- Shopify product and collection pickers (Storyblok's Shopify app) that always read live data by handle
- Signed Storyblok webhook that revalidates exactly the changed pages (and labels on datasource edits) and syncs legal pages into Shopify's policies
- UI microcopy (buttons, empty and error states, aria labels) in a Storyblok `labels` datasource: typed keys with code fallbacks, cached server-side, placeholders and plurals, language dimensions, and a sync script that never overwrites editor changes
- Shortcodes such as `{free_shipping_threshold}` that insert live Shopify shipping values into editor copy
- Markdown mirror of every page (`<url>.md`), `/llms.txt`, and sitemap entries for agents and answer engines
- WebMCP and UCP for agentic commerce, including the Storefront token injection a Headless-only catalog needs
- Images served by the Storyblok Image Service and Shopify CDN through a custom `next/image` loader
- Shopify headless hygiene: Headless channel only, Online Store theme redirect, never a password-protected Online Store
- Optional pre-launch password gate and a deploy checklist

## Install

```sh
npx skills add DominikAngerer/storyblok-shopify-vercel-shop-skill
```

Pick your agents when prompted, or pass `-a claude-code` (see `npx skills --help`). Install vercel/shop's own skills alongside it:

```sh
pnpm dlx skills add vercel/shop --skill '*'
```

## Example prompts

**Claude Code**

> Use the storyblok-shopify-vercel-shop skill to turn this vercel/shop project into a Storyblok-driven store. My Storyblok space is in the EU region; tokens are in .env.local. Start with a dry run of the content model.

**Codex**

> $storyblok-shopify-vercel-shop Scaffold a new vercel/shop storefront in ./shop, connect it to my Shopify store <your-store>.myshopify.com headless-only, and wire Storyblok pages, nav, and footer with Visual Editor preview.

**Cursor**

> Following the storyblok-shopify-vercel-shop skill, add the signed Storyblok webhook and sync our help/legal pages into Shopify's refund and shipping policies.

**v0**

> Build a headless Shopify storefront on the vercel/shop template where Storyblok manages the home page, menus, and footer. Use the storyblok-shopify-vercel-shop skill's content model and templates.

## What you need to do yourself

The agent can't (and shouldn't) do these for you:

1. **Shopify Headless channel**: install it, create a storefront, and copy the public Storefront API token into `.env.local`.
2. **Storyblok space**: create it, note the region and space ID, create preview and public access tokens, and a personal access token for the local setup scripts (never deploy it).
3. **Storyblok's Shopify app**: install it in the space and connect your store, so picker fields can select products and collections.
4. **Shopify Admin app** (optional, for policy sync, shipping shortcodes, and the Shopify scripts): create it in the Shopify Dev Dashboard, grant the scopes the skill lists, install it on the store, and copy the client ID and secret.
5. **Search & Discovery**: configure collection filters in Shopify's Search & Discovery app.
6. **Payments**: activate Shopify Payments (or another provider) before taking real orders.
7. **Vercel**: create the project, add the environment variables, and make sure commits come from an account linked to the project.

## Layout

```
skills/storyblok-shopify-vercel-shop/
├── SKILL.md              # workflow with checkpoints
├── agents/openai.yaml    # Codex display metadata
├── references/           # one file per step, plus gotchas
├── scripts/              # dependency-free Node scripts (schema and labels sync, webhook, Shopify checks)
└── templates/            # starting-point code for the key files
```

## Credits

Pattern from the STRBLK store by Storyblok, built on [vercel/shop](https://github.com/vercel/shop).

## License

MIT, see [LICENSE](LICENSE).
