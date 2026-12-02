# UI microcopy: the labels datasource

Buttons, empty states, status messages, aria labels, and error microcopy are short strings that appear all over the UI. Don't hard-code them, and don't add one `site_config` field per string (the config story turns into a wall of text fields, and every new string needs a schema sync). Keep them in one Storyblok **datasource** named `labels`: a flat key → value list that editors change under **Datasources**, with a default in code for every key. Templates: [../templates/lib/labels/](../templates/lib/labels/). Script: [../scripts/storyblok-labels-sync.mjs](../scripts/storyblok-labels-sync.mjs).

## Contents

- [Labels or story fields](#labels-or-story-fields)
- [Key naming](#key-naming)
- [Code defaults and fallbacks](#code-defaults-and-fallbacks)
- [Reading labels](#reading-labels)
- [Placeholders, shortcodes, plurals](#placeholders-shortcodes-plurals)
- [Languages and markets (dimensions)](#languages-and-markets-dimensions)
- [Syncing defaults to Storyblok](#syncing-defaults-to-storyblok)
- [Revalidation](#revalidation)
- [Visual Editor and Markdown mirrors](#visual-editor-and-markdown-mirrors)
- [Editor guide](#editor-guide)
- [API reference](#api-reference)

## Labels or story fields

| Use a **label** | Use a **story field** |
| --- | --- |
| Button and link text in app UI (`Add to bag`, `Checkout`, `Remove`, `Undo`) | Anything structured: lists, links, pickers, images, blocks (nav, footer columns, promo tiles) |
| Short UI text: titles of drawers and dialogs, input placeholders, table headers | Page-specific or marketing copy (hero headlines, collection intros, product editorial) |
| Empty and status states (`Your bag is empty.`, `Sold out`, `No results for “{query}”`) | Copy that needs rich text, formatting, or a live Visual Editor preview |
| Accessible names (`aria-label`, `sr-only` text) | Settings that drive behavior (upsell collection, announcement on/off) |
| Error microcopy (404/500 headline and text, form errors) | Long text, legal text, help docs (`doc_page`) |

Rule of thumb: if it is one plain string that the same component renders on every page, it is a label. If an editor would want to place, reorder, link, or style it, it belongs in the content model ([content-model.md](content-model.md)).

## Key naming

`area.element[.state]`: lowercase, dots between parts, underscores inside a part. The area is the UI region, not the file name, so keys survive refactors.

| Key | Default |
| --- | --- |
| `cart.title` | Your bag |
| `cart.remove` / `cart.undo` | Remove / Undo |
| `cart.removed` | {title} removed |
| `cart.items.one` / `cart.items.other` | {count} item / {count} items |
| `pdp.add_to_bag` / `pdp.sold_out` / `pdp.size_guide` | Add to bag / Sold out / Size guide |
| `search.placeholder` / `search.no_results` | Search products / No results for “{query}” |
| `error.404.headline` / `error.500.text` | Page not found / Please try again in a moment. |
| `a11y.close_bag` / `a11y.open_menu` | Close bag / Open menu |

Common areas: `nav`, `cart`, `pdp` (product page), `plp` (collection grid), `search`, `account`, `form`, `error`, `a11y`. Never rename a key in place: add the new key, ship the code, then remove the old one from the defaults (the sync reports it as `?` so it can be deleted in Storyblok by hand).

## Code defaults and fallbacks

- `LABEL_DEFAULTS` in `lib/labels/index.ts` lists **every** key with its default (the language the site launches in). `LabelKey` is derived from it, so `label(labels, "cart.titel")` is a type error and adding a key means adding one line.
- A missing key, an empty value, an unreachable Storyblok, or a datasource that doesn't exist yet renders the default. Labels never break a page and never render an empty string.
- `getLabels()` logs once per process in development which keys fell back to defaults and which datasource keys have no default (ignored). Production stays quiet.
- Keep the module free of runtime imports so the sync script can import it.

## Reading labels

- **Server only, cached.** `getLabels(dimension?)` (`lib/labels/server.ts`) fetches the whole datasource in one request (`per_page=1000`, paging if needed) inside `"use cache: remote"` with `cacheLife("max")` and tags `storyblok` + `storyblok:datasource:labels`. Development reads uncached so an edit shows on reload.
- Call it in Server Components (layout, nav, cart drawer shell, product page) and render `label(labels, "pdp.add_to_bag")`.
- **Client components get primitive strings as props**: `<RemoveButton label={label(labels, "cart.remove")} undoLabel={label(labels, "cart.undo")} />`, or a small subset with `pickLabels(labels, ["cart.remove", "cart.undo"])`. Never fetch labels in the browser (no token in the client, no waterfall, no flash of default text).
- Error boundaries (`error.tsx`) are client components: read their strings through a small argument-less Server Action that returns `{ headline, text }`, like other `site_config` copy ([app-wiring.md](app-wiring.md#routes-home-and-catch-all)). `not-found.tsx` is a Server Component and calls `getLabels()` directly.
- Metadata and JSON-LD that contain UI words (e.g. "Sold out" in an availability line) use the same labels.

## Placeholders, shortcodes, plurals

- **Values from code** use `{name}` placeholders: `label(labels, "search.no_results", { query })`, `label(labels, "cart.removed", { title })`. A placeholder without a value stays as typed, so a broken one is visible.
- **Shortcodes** (`{free_shipping_threshold}`, …, [shortcodes.md](shortcodes.md)) work in labels too: `getLabels()` resolves them on the server (Shopify is only called when a label contains one), and `label()` passes unknown braces through. Don't name a code placeholder like a shortcode.
- **Plurals**: one key per plural category, `<base>.one` and `<base>.other` at minimum (add `.zero`, `.two`, `.few`, `.many` only for languages that need them). `plural(labels, "cart.items", count, { locale })` picks the category with `Intl.PluralRules`, falls back to `.other`, and fills `{count}` with the locale-formatted number. Don't build sentences from fragments ("item" + "s").
- Format money and dates with the template's helpers before passing them as vars; labels hold words, Shopify holds numbers.

## Languages and markets (dimensions)

- A datasource **dimension** holds a second value per key, e.g. `de` for German or a market code. Editors switch to the dimension's tab in the datasource and translate.
- `getLabels("de")` requests `dimension=de`; each entry has `value` (default) and `dimension_value` (`null` until translated). An untranslated key falls back to the default value, then to the code default.
- Map the active locale or market to a dimension code in one place (e.g. next-intl's locale from the `enable-i18n` / `enable-shopify-markets` skills). The cache key includes the dimension; all dimensions share the `storyblok:datasource:labels` tag.
- Create a dimension with `storyblok-labels-sync.mjs --dimension de --dimension-name German`, optionally seeding translations with `--translations de.json`.

## Syncing defaults to Storyblok

```sh
node <skill>/scripts/storyblok-labels-sync.mjs --dry-run                       # diff against lib/labels/index.ts
node <skill>/scripts/storyblok-labels-sync.mjs                                 # create datasource + missing keys
node <skill>/scripts/storyblok-labels-sync.mjs --defaults labels.json --dry-run
node <skill>/scripts/storyblok-labels-sync.mjs --dimension de --translations de.json --dry-run
```

- Creates the `labels` datasource if missing, then prints `+` (create), `~` (update), `=` (kept: edited in Storyblok), `?` (only in Storyblok, never deleted).
- **Editors win.** By default only missing keys are created. An existing value is updated only when it still equals what the script wrote last time (baseline in `.cache/`, git-ignored), meaning the code default changed and nobody edited it. Without a baseline (another machine, first run on an existing space) existing values are never touched. `--force` overwrites edited values; show the user the `=` lines first.
- Run it whenever a key is added (part of the definition of done for a component with new UI text), and before deploying code that uses new keys (the code default covers the gap anyway).
- TypeScript defaults need Node with built-in type stripping (22.18+ / 23.6+); otherwise export the defaults to JSON and pass `--defaults`.

## Revalidation

Datasource entries have **no draft/published state**: saving an entry makes it live for every token. Storyblok sends the webhook action `entries_updated` (entry saved or added) or `entries_deleted` with `datasource_slug`, and `dimension: { id, value }` when only one dimension changed. The signed webhook revalidates `storyblok:datasource:<datasource_slug>`; register `datasource.entries_updated` (and `datasource.entries_deleted` where the space offers it) with `storyblok-webhook.mjs`. See [webhook-and-policies.md](webhook-and-policies.md#signed-webhook). Test with:

```sh
node <skill>/scripts/storyblok-send-webhook.mjs https://localhost:3000 --datasource labels   # 200, revalidated storyblok:datasource:labels
```

## Visual Editor and Markdown mirrors

- Labels are **not** live-previewed in the Visual Editor iframe: there is no bridge event for datasources. Editors change them under **Datasources → labels**, save, and reload the preview (local dev reads uncached; production updates through the webhook). Say so in field descriptions and the editor guide.
- Markdown mirrors and `/llms.txt` use the same labels as the HTML (`Sold out`, `Add to bag` wording, error texts), read through `getLabels()` with the same dimension ([markdown-mirrors.md](markdown-mirrors.md#renderer-rules)).

## Editor guide

Ship `docs/labels.md` in the project, generated or hand-kept from `LABEL_DEFAULTS`, and update it with every new key:

```markdown
# Labels (UI text)

Short UI text such as buttons, empty states, and screen-reader labels lives in Storyblok under
**Datasources → labels**. Change the value and save; the site updates within moments.
The Visual Editor preview does not update live; reload it after saving.

- Keep `{placeholders}` exactly as they are; the site fills them (e.g. `{count}`, `{query}`).
- Shortcodes such as `{free_shipping_threshold}` work here too.
- Clearing a value restores the default below. Don't rename or delete keys; ask a developer.
- Translations: switch to the language tab (e.g. `de`) in the datasource.

| Key | Where it appears | Default |
| --- | --- | --- |
| `cart.title` | Bag drawer heading | Your bag |
| `cart.items.one` / `cart.items.other` | Bag item count (1 / many) | {count} item / {count} items |
| `pdp.add_to_bag` | Product page buy button | Add to bag |
| `search.no_results` | Search with no matches | No results for “{query}” |
| `a11y.close_bag` | Screen-reader name of the bag close button | Close bag |
| … | | |
```

## API reference

Verified against Storyblok's docs:

- Content Delivery API: `GET /v2/cdn/datasource_entries?datasource=<slug>&dimension=<code>&per_page=1000&page=<n>&token=<token>`; returns `datasource_entries[{ id, name, value, dimension_value }]` and `cv`. `per_page` max is 1000; there is no `version` parameter. Without `cv` the CDN redirects to the current cache version. ([entries](https://www.storyblok.com/docs/api/content-delivery/v2/datasources/retrieve-multiple-datasource-entries), [pagination](https://www.storyblok.com/docs/api/content-delivery/v2#pagination), [caching](https://www.storyblok.com/docs/concepts/caching))
- Management API: `GET/POST /v1/spaces/:space_id/datasources` (`{ datasource: { name, slug } }`), `PUT /datasources/:id` with `dimensions_attributes: [{ name, entry_value }]` to add a dimension; `GET /datasource_entries?datasource_id=<id>[&dimension=<dimension_id>]`, `POST /datasource_entries` (`{ datasource_entry: { datasource_id, name, value } }`), `PUT /datasource_entries/:id` (`{ datasource_entry: { name, value, dimension_value }, dimension_id }` for a dimension value). ([datasources](https://www.storyblok.com/docs/api/management/datasources/), [entries](https://www.storyblok.com/docs/api/management/datasource-entries/))
- Webhooks: payload actions `entries_updated`, `entries_deleted` with `datasource_slug`; MAPI trigger `datasource.entries_updated`. ([webhooks](https://www.storyblok.com/docs/concepts/webhooks), [webhook object](https://www.storyblok.com/docs/api/management/webhooks/the-webhook-object))

## Verified against a live space (December 2026)

- Entry names with dots (`cart.title`) are stored and returned unchanged by the Management and Delivery APIs.
- `PUT /datasources/:id` with only the new dimension in `dimensions_attributes` adds it and keeps existing dimensions; writing `dimension_value` needs `dimension_id`.
- `GET /webhook_endpoints/allowed_actions` lists both `datasource.entries_updated` and `datasource.entries_deleted`.
- Saved entries are served immediately with both the preview and the public token; the CDN cache version changes on every edit.
