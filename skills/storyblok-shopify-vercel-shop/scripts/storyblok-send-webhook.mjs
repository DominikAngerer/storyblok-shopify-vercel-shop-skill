#!/usr/bin/env node
// Posts a Storyblok-style webhook, signed the way Storyblok signs it, to a running site.
import { createHmac } from "node:crypto";

import { flagValue, requireEnv, run } from "./_lib/env.mjs";
import { cdn, spaceId } from "./_lib/storyblok.mjs";

const USAGE = `
Send a signed test webhook (hex HMAC-SHA1 of the raw body in "webhook-signature") to a running site.

Usage:
  node storyblok-send-webhook.mjs <base-url> <full_slug> [--bad | --unsigned] [--action=published]
  node storyblok-send-webhook.mjs <base-url> --all-policies
  node storyblok-send-webhook.mjs <base-url> --datasource labels [--dimension de] [--action=entries_deleted]

Flags:
  --bad            Sign with a wrong secret (expect 401).
  --unsigned       Send without a signature (expect 401).
  --action=<a>     Payload action (default: published).
  --all-policies   Send one webhook per published help/ and legal/ doc_page that maps to a Shopify policy.
  --datasource <s> Send a datasource event (default action entries_updated) for datasource slug <s>.
  --dimension <d>  With --datasource: include dimension { value: <d> } like a single-dimension edit.
  --path <p>       Route path (default: /api/storyblok/webhook).
  --root <dir>     Project root holding .env.local.

Env: STORYBLOK_PUBLIC_TOKEN, STORYBLOK_SPACE_ID, STORYBLOK_REGION, STORYBLOK_WEBHOOK_SECRET.

Each call runs the route for real, including side effects such as the Shopify policy sync.
Local dev with a self-signed certificate: prefix NODE_TLS_REJECT_UNAUTHORIZED=0 (local only).
`;

await run(USAGE, async (argv) => {
  const [base, ...rest] = argv;
  const valueFlags = ["--path", "--datasource", "--dimension"].map((flag) => flagValue(argv, flag));
  const slug = rest.find((arg) => !arg.startsWith("--") && !valueFlags.includes(arg));
  const flags = new Set(rest.filter((arg) => arg.startsWith("--")));
  const datasource = flagValue(argv, "--datasource");
  const action =
    [...flags].find((f) => f.startsWith("--action="))?.split("=")[1] ?? (datasource ? "entries_updated" : "published");
  const routePath = flagValue(argv, "--path") ?? "/api/storyblok/webhook";

  if (!base?.startsWith("http") || (!slug && !datasource && !flags.has("--all-policies"))) {
    console.error(USAGE.trim());
    process.exitCode = 1;
    return;
  }
  const sign = (body, secret) => createHmac("sha1", secret).update(body).digest("hex");

  async function post(body, name) {
    const headers = { "Content-Type": "application/json" };
    if (!flags.has("--unsigned")) {
      headers["webhook-signature"] = sign(body, flags.has("--bad") ? "wrong-secret" : process.env.STORYBLOK_WEBHOOK_SECRET);
    }
    const res = await fetch(new URL(routePath, base), { body, headers, method: "POST" });
    console.log(name, res.status, await res.text());
  }

  if (datasource) {
    requireEnv("STORYBLOK_SPACE_ID", "STORYBLOK_WEBHOOK_SECRET");
    const dimension = flagValue(argv, "--dimension");
    const body = JSON.stringify({
      action,
      datasource_slug: datasource,
      space_id: Number(spaceId()),
      text: `The datasource entry test has been ${action === "entries_deleted" ? "deleted" : "saved"}.`,
      ...(dimension ? { dimension: { id: 0, value: dimension } } : {}),
    });
    await post(body, `datasource:${datasource}`);
    return;
  }

  requireEnv("STORYBLOK_PUBLIC_TOKEN", "STORYBLOK_SPACE_ID", "STORYBLOK_WEBHOOK_SECRET");
  const token = process.env.STORYBLOK_PUBLIC_TOKEN;

  async function send(story) {
    const body = JSON.stringify({
      action,
      full_slug: story.full_slug,
      space_id: Number(spaceId()),
      story_id: story.id,
      story_uuid: story.uuid,
      text: `The user x ${action} the Story ${story.name} (${story.full_slug})`,
    });
    await post(body, story.full_slug);
  }

  if (flags.has("--all-policies")) {
    for (const startsWith of ["help/", "legal/"]) {
      const { stories } = await cdn("stories", { starts_with: startsWith, token, version: "published" });
      for (const story of stories) {
        const policy = story.content.shopify_policy;
        if (story.content.component === "doc_page" && policy && policy !== "none") await send(story);
      }
    }
    return;
  }
  await send((await cdn(`stories/${slug}`, { token, version: "published" })).story);
});
