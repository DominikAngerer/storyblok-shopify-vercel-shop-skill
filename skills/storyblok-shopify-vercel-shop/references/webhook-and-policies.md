# Docs, signed webhook, and Shopify policy sync

## Contents

- [Help and legal docs](#help-and-legal-docs)
- [Signed webhook](#signed-webhook)
- [Policy sync](#policy-sync)
- [Testing](#testing)

## Help and legal docs

- `doc_page` stories live in `help/*` and `legal/*` and render through the catch-all route with a doc layout (title, intro, last updated, body bloks, sibling nav built from the folder's published stories in Storyblok's order).
- Body bloks: `rich_text`, `faq_accordion` → `faq_item`, `size_table`, `callout` (`internal_note` hides review notes from the policy sync), `shipping_rates` (live table from Shopify).
- Footer columns (in `site_config`) link to them; `llms.txt` and the sitemap list them.

## Signed webhook

Template: [../templates/app/api/storyblok/webhook/route.ts](../templates/app/api/storyblok/webhook/route.ts).

1. Reject with 503 when `STORYBLOK_WEBHOOK_SECRET` is unset.
2. Read the **raw body** (`await request.text()`) and verify `webhook-signature` = hex `HMAC-SHA1(secret, body)` with `timingSafeEqual`. 401 on mismatch.
3. Parse and validate the payload with zod (`action`, `full_slug`, `old_full_slug`, `story_id`, `space_id`, `datasource_slug`, `dimension`).
4. Story events: `revalidateTag("storyblok")` plus `storyblok:<full_slug>` and `storyblok:<old_full_slug>` (moves) with `{ expire: 0 }`.
5. Datasource events (`entries_updated`, `entries_deleted`, with `datasource_slug`): revalidate only `storyblok:datasource:<datasource_slug>`, e.g. the [labels datasource](labels-datasource.md). All dimensions share the tag; the optional `dimension: { id, value }` (sent when only one dimension changed) isn't needed for that.
6. On `published`, run the policy sync (below). Return 502 if the sync fails so Storyblok's webhook log shows it.

Register it (after the deployment has the same secret):

```sh
openssl rand -hex 32            # generate the secret; set it in .env.local and on Vercel
node <skill>/scripts/storyblok-webhook.mjs https://<domain> --dry-run
node <skill>/scripts/storyblok-webhook.mjs https://<domain>
node <skill>/scripts/storyblok-webhook.mjs --list
```

Events: `story.published`, `story.unpublished`, `story.deleted`, `story.moved`, and `datasource.entries_updated` (an entry saved or added). Storyblok also sends `entries_deleted` payloads; the script subscribes `datasource.entries_deleted` when the space's `GET /webhook_endpoints/allowed_actions` lists it. If not, a deleted label keeps its cached value until the next label save or story publish; deleting keys is rare because code defaults cover them. If a pre-launch gate is on, the webhook path must bypass it.

Datasource entries have no draft/published state, so an editor's save is live immediately and the webhook is the only thing that refreshes cached labels.

## Policy sync

Shopify shows its own policy pages at checkout (`/policies/*` on the Shopify domain). Keeping them in Storyblok avoids two sources of truth.

- `doc_page.shopify_policy` maps a story to `REFUND_POLICY`, `SHIPPING_POLICY`, `PRIVACY_POLICY`, `TERMS_OF_SERVICE`, or `CONTACT_INFORMATION`. One story per policy.
- On publish: fetch the **published** story by ID, skip unless it is a `doc_page` with a policy, render the body to HTML (rich text → HTML with escaping; FAQ → `<h2>/<h3>` + answers; tables → `<table>`; callouts → `<blockquote>` unless `internal_note`; `shipping_rates` → a table from live Shopify data), resolve shortcodes with **uncached** Shopify data (fail rather than ship unreplaced tokens), compare with the current policy body, and write only on change via the Admin API (`shopPolicyUpdate`, scopes `read_legal_policies`/`write_legal_policies`). Revalidate the template's `policies` cache tag after an update.
- Make site-relative links absolute (Shopify serves policies from its own domain); use the production URL (`VERCEL_PROJECT_PRODUCTION_URL` or `shopConfig.site.url`).
- Unpublishing leaves Shopify untouched.
- Don't map a policy (privacy in particular) until the merchant's legal review approves the Storyblok text; until then Shopify's own text stays.
- After shipping rates change in Shopify, re-publish the stories that embed shipping facts so Shopify's policies update too (`storyblok-send-webhook.mjs <site> --all-policies` does this for every mapped story).
- Validate the Admin GraphQL (`shop { … }` policy read, `shopPolicyUpdate`) with the Shopify AI Toolkit / docs before writing it.

## Testing

```sh
node <skill>/scripts/storyblok-send-webhook.mjs https://localhost:3000 help/shipping              # 200, revalidated tags
node <skill>/scripts/storyblok-send-webhook.mjs https://localhost:3000 help/shipping --bad        # 401
node <skill>/scripts/storyblok-send-webhook.mjs https://localhost:3000 help/shipping --unsigned   # 401
node <skill>/scripts/storyblok-send-webhook.mjs https://localhost:3000 --datasource labels         # 200, storyblok:datasource:labels
node <skill>/scripts/storyblok-send-webhook.mjs https://<domain> --all-policies
```

Each signed call runs the route for real, including the policy write. Local HTTPS with mkcert may need `NODE_TLS_REJECT_UNAUTHORIZED=0` for the script (local only).
