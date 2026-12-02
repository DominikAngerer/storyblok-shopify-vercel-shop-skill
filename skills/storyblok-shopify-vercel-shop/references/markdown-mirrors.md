# Markdown mirrors, llms.txt, and sitemap

Every page has a Markdown representation for agents and answer engines: `<path>.md` (`/index.md` for home) or the page URL with `Accept: text/markdown`. vercel/shop already ships this for home, products, collections, and search; this step extends it to every Storyblok story.

## Contents

- [How the template routes Markdown](#how-the-template-routes-markdown)
- [Adding Storyblok stories](#adding-storyblok-stories)
- [Renderer rules](#renderer-rules)
- [llms.txt](#llmstxt)
- [Sitemap](#sitemap)
- [Verify](#verify)

## How the template routes Markdown

`proxy.ts` calls `getMarkdownRewritePath(request)` from `lib/markdown/representation` and rewrites matching requests to Route Handlers under `app/md/**`. `markdownHeaders()` sets `text/markdown`, a canonical `Link`, `Vary: Accept`, and `X-Robots-Tag: noindex`.

## Adding Storyblok stories

1. In `getMarkdownPath(pathname)`, keep the template's mappings (`/` → `/md`, `/search`, `/collections/*`, `/products/*`), return `null` for app-only paths (`/account`, `/api`, `/cart`, `/policies`, `/agent`, `/eve`, `/md`, `/blogs`, `/pages`, …), and map **everything else** to `/md/stories<path>`.
2. In `getMarkdownMirrorPath`, fall back to `/md/stories<path>` for an explicit `.md` request so it gets a Markdown 404, not an HTML page.
3. Add `app/md/stories/[...slug]/route.ts` ([template](../templates/app/md/stories/%5B...slug%5D/route.ts)): routable stories only; loads products and shortcode values, calls `storyToMarkdown`. Cache headers: `public, max-age=86400, stale-while-revalidate=604800`; 404 for unknown stories.
4. Point `/md` (home) at story `home` and append the Storyblok parts to the product and collection Markdown routes: `products/<handle>` editorial after the Shopify facts, `collections/<handle>` headline/intro/promo tiles/body before or after the product list.

## Renderer rules

Template: [../templates/lib/markdown/storyblok/index.ts](../templates/lib/markdown/storyblok/index.ts).

- **A section or content type isn't done until it renders here.** Add a `case` for every component in the content model; unknown blocks render nothing.
- One H1 per document: the first heading-bearing section (usually the hero) takes it; otherwise the story title.
- Frontmatter via the template's `markdownFrontmatter` (title, description, canonical URL, last updated).
- Absolute links (`new URL(path, shopConfig.site.url)`), escaped text (`escapeMarkdown`).
- Products: load with the same cached `get*` reads as the HTML (`loadStoryProducts`) so prices and availability match; list `- [Title](url): $price` and mark sold out.
- Resolve shortcodes before rendering.
- UI words (`Sold out`, `Add to bag`, error texts) come from the same labels as the HTML via `getLabels()`, with the same dimension ([labels-datasource.md](labels-datasource.md)); never re-type them in the renderer.
- Images: alt text and captions, not bare URLs. Interactive or decorative sections (marquees, physics, motion) render their meaningful text or links only.
- Doc pages: title, intro, "Last updated", body bloks (FAQ as `###` questions, tables as Markdown tables, `shipping_rates` as a live table), and links to sibling docs.

## llms.txt

Extend the template's `app/llms.txt/route.ts`:

- Say that **every** page has a Markdown mirror and that content comes from Storyblok while prices/availability come live from Shopify.
- Group `getRoutableStories()` by folder (`Help`, `Legal`, `Pages`) with links to their `.md` URLs and the `seo_description`/`intro` summary (shortcodes resolved).
- Keep the template's UCP / "buy for a shopper" section, collections, and discovery links.

## Sitemap

Add routable stories (except `home`, already `/`) to the static shard of the template's sitemap with `published_at` as `lastmod`.

## Verify

```sh
curl -s https://localhost:3000/index.md | head -40
curl -s -H 'Accept: text/markdown' https://localhost:3000/help/shipping | head -40
curl -s https://localhost:3000/llms.txt
curl -s -o /dev/null -w '%{http_code}\n' https://localhost:3000/does-not-exist.md   # 404, Markdown body
```

Check the `.md` mirror of every page you touch.
