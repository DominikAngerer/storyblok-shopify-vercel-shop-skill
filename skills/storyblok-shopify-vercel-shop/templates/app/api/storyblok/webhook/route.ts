// TEMPLATE (storyblok-shopify-vercel-shop skill): signed Storyblok webhook.
// Verifies hex(HMAC-SHA1(secret, raw body)) from the `webhook-signature` header, revalidates the
// `storyblok` tag plus the per-story tags, and (optionally) syncs doc_page stories into Shopify policies.
// Register it with scripts/storyblok-webhook.mjs; test it with scripts/storyblok-send-webhook.mjs.
import crypto from "node:crypto";

import { revalidateTag } from "next/cache";
import { z } from "zod";

import { CACHE_TAGS } from "@/lib/cache-tags";
// Optional policy sync (references/webhook-and-policies.md):
// import { syncDocPolicy } from "@/lib/docs/server";

const SIGNATURE_PATTERN = /^[0-9a-f]{40}$/i;

const payloadSchema = z.object({
  action: z.string().max(64),
  full_slug: z.string().max(200).optional(),
  old_full_slug: z.string().max(200).optional(),
  space_id: z.union([z.number(), z.string()]).optional(),
  story_id: z.union([z.number(), z.string().regex(/^\d+$/)]).optional(),
});

function verifySignature(body: string, signature: string | null, secret: string): boolean {
  if (!signature || !SIGNATURE_PATTERN.test(signature)) return false;
  const expected = crypto.createHmac("sha1", secret).update(body, "utf8").digest();
  return crypto.timingSafeEqual(expected, Buffer.from(signature, "hex"));
}

export async function POST(request: Request) {
  const secret = process.env.STORYBLOK_WEBHOOK_SECRET;
  if (!secret) return Response.json({ error: "Webhook not configured" }, { status: 503 });

  // Verify the raw body before parsing it.
  const body = await request.text();
  if (!verifySignature(body, request.headers.get("webhook-signature"), secret)) {
    return Response.json({ error: "Invalid signature" }, { status: 401 });
  }

  let json: unknown;
  try {
    json = JSON.parse(body);
  } catch {
    return Response.json({ error: "Invalid JSON" }, { status: 400 });
  }
  const parsed = payloadSchema.safeParse(json);
  if (!parsed.success) return Response.json({ error: "Invalid payload" }, { status: 400 });
  const payload = parsed.data;

  // Moves and renames revalidate the old slug too.
  const tags = new Set<string>([CACHE_TAGS.storyblok]);
  for (const slug of [payload.full_slug, payload.old_full_slug]) {
    if (slug) tags.add(CACHE_TAGS.storyblokStory(slug.replace(/^\/+|\/+$/g, "")));
  }
  for (const tag of tags) revalidateTag(tag, { expire: 0 });

  // let policy;
  // if (payload.action === "published" && payload.story_id !== undefined) {
  //   policy = await syncDocPolicy(payload.story_id).catch(() => ({ status: "failed" as const }));
  //   if (policy.status === "updated") revalidateTag(CACHE_TAGS.policies, { expire: 0 });
  // }

  return Response.json({
    action: payload.action,
    full_slug: payload.full_slug ?? null,
    revalidated: [...tags],
  });
}
