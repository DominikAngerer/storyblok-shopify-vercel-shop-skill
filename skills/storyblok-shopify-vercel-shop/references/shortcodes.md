# Live Shopify data via shortcodes

Shipping thresholds, rates, and countries belong to Shopify; checkout charges what Shopify says. Editors type a shortcode such as `{free_shipping_threshold}` and the storefront swaps in the current value whenever it renders. Templates: [../templates/lib/shortcodes/](../templates/lib/shortcodes/).

## Contents

- [Shortcodes](#shortcodes)
- [Data source](#data-source)
- [Where they resolve](#where-they-resolve)
- [Behavior rules](#behavior-rules)
- [Editor guide](#editor-guide)

## Shortcodes

| Shortcode | Value | Rule |
| --- | --- | --- |
| `{free_shipping_threshold}` | lowest order value that unlocks a free rate | min subtotal condition of a zero-price rate |
| `{standard_shipping}` | cheapest paid rate that applies to every order | unconditional rates, sorted by price, first |
| `{express_shipping}` | most expensive unconditional rate, if more than one | last of the same list |
| `{shipping_countries}` | countries in the shipping zones, as running text | `Intl.ListFormat`, with "the US"/"the UK" style short names; `*` → "worldwide" |

Format prices with the template's money helpers and drop whole cents ("$70", not "$70.00"). Add your own shortcodes the same way (e.g. a returns window from a metafield) by extending `SHORTCODES` and the values function.

## Data source

- Admin API (client-credentials app, scope `read_shipping`): list `deliveryProfiles(merchantOwnedOnly: true)`, pick the `default` one, then query that profile's `profileLocationGroups → locationGroupZones → zone { countries } + methodDefinitions(eligible: true) { active name rateProvider methodConditions }`. Querying zones for every profile at once exceeds Shopify's 1000-point query cost limit; read the default profile on its own.
- Normalize to a domain type (`methods: [{ name, price, minSubtotal?, maxSubtotal?, countries }]`, `freeShippingThreshold`, `countries`). Never hand-write Shopify response types; validate the query with the Shopify AI Toolkit / docs.
- Cache with `"use cache: remote"`, `cacheLife("hours")`, tag `shopify:shipping`. Shopify sends no webhook for delivery-profile changes; refresh on demand with the template's revalidate route: `curl -X POST -H "Authorization: Bearer $REVALIDATE_SECRET" "https://<domain>/api/revalidate?tag=shopify:shipping"`.
- The cart's free-shipping progress bar should read the threshold from the same cached function, not from a shortcode.

## Where they resolve

Resolve with `resolveShortcodes(value)` (only calls Shopify when the content contains a shortcode or a `shipping_rates` block):

- announcement bar and other `site_config` copy (product info rows)
- labels (`getLabels()` resolves them, e.g. a bag hint "Free shipping over {free_shipping_threshold}"; [labels-datasource.md](labels-datasource.md))
- `rich_text` sections, doc pages (every text field, FAQ, callouts, size table notes, shipping rates headline/note)
- story metadata (`seo_title`, `seo_description`)
- Markdown mirrors and `/llms.txt`
- the Shopify policy sync (with **uncached** data, failing loudly)

Sections that don't resolve them show the braces; list supported fields in the editor guide and in field descriptions.

## Behavior rules

- Unknown shortcodes, typos, and shortcodes without a Shopify value stay **as typed**, braces included, so mistakes are visible in preview.
- If Shopify is unreachable, page rendering continues with tokens as typed (log a warning); the `shipping_rates` table is omitted rather than showing wrong numbers.
- Skip `_uid`, `_editable`, `component` keys when replacing deep in a story.
- A line in structured UI (e.g. product info rows) whose shortcode can't be filled may be hidden rather than show braces; decide per component.

## Editor guide

Ship a short Markdown guide for editors in the project (e.g. `docs/shortcodes.md`): what shortcodes are, exact spelling (lowercase, underscores, braces, no spaces), where they work and don't, an example table with today's values, how long changes take to appear (cache lifetime), and "re-publish policy-linked pages after a rate change". Keep it in sync when a shortcode or supported field changes.
