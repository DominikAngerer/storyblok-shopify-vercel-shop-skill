#!/usr/bin/env node
// Creates or updates the Storyblok webhook that revalidates the storefront (and syncs policies).
import { flagValue, requireEnv, run } from "./_lib/env.mjs";
import { mapi } from "./_lib/storyblok.mjs";

const USAGE = `
Create or update the storefront's Storyblok webhook (matched by name), signed with STORYBLOK_WEBHOOK_SECRET.

Usage:
  node storyblok-webhook.mjs https://<site> [--dry-run] [--name "<name>"] [--path /api/storyblok/webhook]
  node storyblok-webhook.mjs --list

Flags:
  --dry-run   Print what would be created/updated (secret redacted).
  --list      Print existing webhooks with secrets redacted.
  --name      Webhook name used for matching (default: "Storefront revalidate + Shopify policy sync").
  --path      Route path on the site (default: /api/storyblok/webhook).
  --root      Project root holding .env.local.

Events: story published/unpublished/deleted/moved and datasource.entries_updated
        (+ datasource.entries_deleted when the space's allowed_actions lists it).

Env: STORYBLOK_PERSONAL_ACCESS_TOKEN, STORYBLOK_SPACE_ID, STORYBLOK_REGION, STORYBLOK_WEBHOOK_SECRET
     (set the same STORYBLOK_WEBHOOK_SECRET on the deployment first).
`;

// datasource.entries_updated fires when an entry is saved or added (labels datasource → revalidate).
const ACTIONS = ["datasource.entries_updated", "story.deleted", "story.moved", "story.published", "story.unpublished"];
// Subscribed too when the space lists it in /webhook_endpoints/allowed_actions (needs admin/owner role).
const OPTIONAL_ACTIONS = ["datasource.entries_deleted"];
const redact = (webhook) => ({ ...webhook, secret: webhook.secret ? "[set]" : "" });

await run(USAGE, async (args) => {
  const name = flagValue(args, "--name") ?? "Storefront revalidate + Shopify policy sync";
  const routePath = flagValue(args, "--path") ?? "/api/storyblok/webhook";
  const site = args.find((arg) => arg.startsWith("https://"));
  if (!args.includes("--list") && !site) {
    console.error(USAGE.trim());
    process.exitCode = 1;
    return;
  }
  requireEnv("STORYBLOK_PERSONAL_ACCESS_TOKEN", "STORYBLOK_SPACE_ID");
  const { webhook_endpoints: existing } = await mapi("GET", "/webhook_endpoints/");
  if (args.includes("--list")) {
    console.log(JSON.stringify(existing.map(redact), null, 1));
    return;
  }
  requireEnv("STORYBLOK_WEBHOOK_SECRET");

  const allowed = await mapi("GET", "/webhook_endpoints/allowed_actions")
    .then((res) => new Set((res.allowed_actions ?? []).map((item) => (typeof item === "string" ? item : item.action))))
    .catch(() => new Set());
  const actions = [...ACTIONS, ...OPTIONAL_ACTIONS.filter((action) => allowed.has(action))].sort();

  const webhook_endpoint = {
    actions,
    activated: true,
    description:
      "Revalidates Storyblok cache tags (stories and datasources such as labels) and mirrors doc_page stories with a shopify_policy into Shopify policies.",
    endpoint: new URL(routePath, site).toString(),
    name,
    secret: process.env.STORYBLOK_WEBHOOK_SECRET,
  };
  const current = existing.find((webhook) => webhook.name === name);
  if (args.includes("--dry-run")) {
    console.log(current ? `[dry] would update #${current.id}` : "[dry] would create", redact(webhook_endpoint));
    return;
  }
  const res = current
    ? await mapi("PUT", `/webhook_endpoints/${current.id}`, { webhook_endpoint })
    : await mapi("POST", "/webhook_endpoints/", { webhook_endpoint });
  console.log(current ? "updated" : "created", redact(res.webhook_endpoint));
});
