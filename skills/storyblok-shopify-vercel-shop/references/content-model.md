# Storyblok content model

The content model is code: a JS module synced to Storyblok with `scripts/storyblok-sync.mjs`. The default model is [../scripts/content-model.mjs](../scripts/content-model.mjs). Copy it into the project (for example `scripts/storyblok/content-model.mjs`) so it is versioned with the components that render it, then edit and sync from there.

## Contents

- [Ownership rules](#ownership-rules)
- [Story layout](#story-layout)
- [Component catalog](#component-catalog)
- [Field types](#field-types)
- [Shopify picker fields](#shopify-picker-fields)
- [Syncing safely](#syncing-safely)
- [Changing content in existing stories](#changing-content-in-existing-stories)
- [Optional extensions](#optional-extensions)

## Ownership rules

- **Storyblok owns the experience**: pages and sections, nav, announcement bar, footer, help and legal docs, product-page editorial, collection-page marketing, and UI microcopy. Never hard-code copy, menus, or links an editor should own.
- **Structured or page-specific content → a field** in the content model (links, pickers, blocks, rich text, marketing copy).
- **UI microcopy → the `labels` datasource** (buttons, empty and status states, aria labels, error-page and cart wording), with a default in code for every key. Don't add one `site_config` field per string. See [labels-datasource.md](labels-datasource.md).
- **Shopify owns commerce facts**: titles of products, prices, variants, availability, currency, shipping rates and thresholds. Storyblok stores *references* (handles) and *copy*, never prices or rates. Use shortcodes for shipping facts in copy ([shortcodes.md](shortcodes.md)).

## Story layout

| Story / folder | Content type | Renders at | Notes |
| --- | --- | --- | --- |
| `home` | `page` | `/` | |
| any other slug | `page` / `doc_page` | `/<full_slug>` | via the catch-all route |
| `config` | `site_config` | never (Visual Editor preview only) | global chrome (structured settings), one story |
| `products/<handle>` | `product_content` | inside `/products/<handle>` | slug = Shopify product handle |
| `collections/<handle>` | `collection_content` | inside `/collections/<handle>` | slug = Shopify collection handle |
| `help/*`, `legal/*` | `doc_page` | `/help/*`, `/legal/*` | optional Shopify policy sync |

Set each folder's **default content type** (`default_root`) so editors get the right type automatically. `--seed-missing` creates these folders and a `home`, `config`, and `help/shipping` story if they don't exist.

## Component catalog

Groups matter: `page.body` accepts **any component in the "Sections" group** (`restrict_type: "groups"`), so a new section is available everywhere once it is in that group.

### Content types (root)

| Name | Fields |
| --- | --- |
| `page` | `body` (Sections), `seo_title` (≤70), `seo_description` (≤160) |
| `site_config` | `announcement`, `nav_links` (`nav_link` / `nav_dropdown` / `nav_products`), `nav_cta` (max 1), `footer_tagline`, `footer_columns` (max 5 `footer_column`), `cart_upsell_collection` (collection picker). Structured settings only: cart, error-page, and other UI wording are [labels](labels-datasource.md) |
| `product_content` | `product` (product picker), `headline`, `story` (richtext), `body` (Sections) |
| `collection_content` | `collection` (collection picker), `eyebrow`, `headline`, `intro`, `image`, `promo_tiles` (`promo_tile`), `body` (Sections), SEO |
| `doc_page` | `title`, `intro`, `last_updated`, `body` (`rich_text`, `faq_accordion`, `size_table`, `callout`, `shipping_rates`), `shopify_policy` (none/refund/shipping/privacy/terms/contact), SEO |

### Sections (group "Sections")

| Name | Fields | Shopify data |
| --- | --- | --- |
| `hero` | `eyebrow`, `headline`, `subline`, `buttons` (≤2), `image`, `product` (picker) | optional featured product card |
| `rich_text` | `text` (richtext; shortcodes resolve) | shortcodes |
| `product_grid` | `headline`, `collection` (picker), `products` (picker, ≤12), `limit` | live product cards |
| `feature_list` | `headline`, `items` (`feature_item`) | |
| `image_gallery` | `headline`, `images` (multiasset), `caption` | |
| `cta_banner` | `headline`, `text`, `buttons` (≤2) | |

### Elements (nested only)

`button` (label, link, style), `nav_link` (label, link), `nav_dropdown` (label, links), `nav_products` (label, collection picker, show_all_label; renders live titles/prices), `footer_column` (title, links), `feature_item` (title, text, image), `promo_tile` (position, headline, text, link, image; placed inside the collection grid after `position` products).

### Docs (group "Docs", `doc_page` body)

`faq_accordion` (headline, items) → `faq_item` (question, answer richtext), `size_table` (headline, unit_note, table), `callout` (tone, text, `internal_note` hidden from the policy sync), `shipping_rates` (headline, note; the table itself is live from Shopify).

Each component needs three things before it is done: the schema here, a React component in the registry ([app-wiring.md](app-wiring.md)), and a Markdown case ([markdown-mirrors.md](markdown-mirrors.md)).

## Field types

Builders in `scripts/_lib/components.mjs` (all take `(displayName, extra)`, where `extra` is any Storyblok field option such as `description`, `required`, `max_length`, `default_value`):

| Builder | Storyblok type | Notes |
| --- | --- | --- |
| `text`, `textarea`, `markdown` | `text`, `textarea`, `markdown` | |
| `richtext` | `richtext` | render with `StoryblokRichText`; Markdown via a small renderer |
| `number`, `boolean`, `datetime`, `table` | same | number values arrive as strings |
| `option(name, values, default)` | `option` | `values`: `["a","b"]` or `[["value","Label"]]` |
| `asset`, `multiasset` | `asset`, `multiasset` | images by default |
| `multilink` | `multilink` | resolve with `resolveLink` (story links → storefront path) |
| `bloks(name, whitelist)` | `bloks` | restricted to named components |
| `sectionBloks(name)` | `bloks` | restricted to the "Sections" group |
| `tab(name, keys)` | `tab` | groups fields in the editor UI |
| `shopify(name, { kind, limit })` | `custom` (plugin) or `text` | see below |

`define(group, name, displayName, description, () => schema, { is_root, is_nestable, preview_field, color })`. Content types use `{ is_root: true, is_nestable: false }`.

## Shopify picker fields

Install Storyblok's **Shopify** app (field plugin `sb-shopify-v2`) in the space and connect it to the store. The sync script then uses it automatically; otherwise it probes for the legacy `sb-shopify` plugin and finally falls back to plain text handle fields (`--text-pickers` forces this).

Field options per plugin:

| Plugin | Options |
| --- | --- |
| `sb-shopify-v2` | `storeDomain` = the store's **permanent** myshopify domain (Admin API `shop.myshopifyDomain`, e.g. `abc123-x1.myshopify.com`), `limit`, `selectOnly` = `product` \| `collection` |
| `sb-shopify` (legacy) | `endpoint` = `https://<your-store>.myshopify.com`, `token` = public Storefront token, `limit`, `selectOnly` = `product` \| `category` |

Stored value (what the app reads):

```json
{
  "plugin": "sb-shopify-v2",
  "items": [
    { "id": "gid://shopify/Product/123", "handle": "classic-tee", "name": "Classic Tee", "type": "product", "image": "https://cdn.shopify.com/…", "sku": false, "variants": [{ "id": "…", "sku": "…", "title": "S" }] }
  ]
}
```

Collections are stored with `"type": "category"` and `childCount`. Always read pickers with `parseShopifyHandles(value)` ([../templates/lib/storyblok/index.ts](../templates/lib/storyblok/index.ts)): it accepts the object shape **and** comma-separated handle strings (text fields, legacy content, hand-written seeds). Use the handle, never the cached `name`/`image`, to fetch live data from Shopify. After switching from text fields to the plugin, convert stored strings with `scripts/storyblok-migrate-pickers.mjs --dry-run`, then without the flag.

## Syncing safely

```sh
node <skill>/scripts/storyblok-sync.mjs --model scripts/storyblok/content-model.mjs --dry-run   # diff
node <skill>/scripts/storyblok-sync.mjs --model scripts/storyblok/content-model.mjs             # apply
node <skill>/scripts/storyblok-sync.mjs --model … --seed-missing                                 # first run in a new space
```

- Without credentials, `--dry-run` prints the model offline.
- The diff prints `+field` (added), `~field` (changed), `-field` (removed). **Sync is authoritative**: a field that exists only in the Storyblok UI is removed, and its content disappears from the editor. Add it to the model first.
- No flag creates, overwrites, or deletes stories except `--seed-missing` (creates missing ones only) and `--overwrite-stories` (replaces seed stories wholesale and publishes them, new `_uid`s; prints the slugs and waits 5 s). Only use `--overwrite-stories` on a fresh, empty space.
- `--delete-demo-components` removes Storyblok's starter `feature`, `grid`, `teaser`.
- MAPI is rate-limited (~3 req/s on most plans); the scripts throttle and back off on 429.

## Changing content in existing stories

Editors own story content. When a script must change it (migrations, adding a footer column):

1. `GET` the story, change only what's needed in the content tree, **keep every `_uid`**.
2. Back up the original JSON (e.g. `.cache/storyblok-backups/`).
3. Save with `force_update`; publish only if the story was **cleanly published** (`published && !unpublished_changes`), otherwise save as draft so pending editor work isn't published. `saveStoryContent` in `scripts/_lib/storyblok.mjs` does this.

Never re-create a story to change it: new `_uid`s break Visual Editor references and lose editor work.

## Optional extensions

- **Search promotions**: a `search_promotion` content type in `search-promotions/*` (keywords, headline, text, links, image, active, priority). Load the published list once server-side (cached under the `storyblok` tag), match keywords in the browser, render one card above Shopify's results in the search menu and `/search`, and in `/search.md`. Shopify's search query and ranking stay untouched; the folder is unroutable except as a Visual Editor preview.
- **Brand artwork**: upload artwork to a Storyblok asset folder (MAPI signed upload) and reference it via an `option` field preset mapped to asset URLs in code, instead of shipping it in `public/`.
- **More global content**: structured pieces with links or icons (product-page info rows, cart trust row, 404 buttons) are bloks in `site_config`; their plain wording (`Free returns`, `Back to shop`) can be labels.
- **Upgrading a space that still has `cart_title`, `cart_empty_text`, `not_found_*`, `error_*` in `site_config`**: the sync diff shows them as `-field`, and syncing removes their content from the editor. Copy the editors' current values into the label defaults (or straight into the datasource) first, run `storyblok-labels-sync.mjs`, switch the components to `label()`, then sync the trimmed model.
