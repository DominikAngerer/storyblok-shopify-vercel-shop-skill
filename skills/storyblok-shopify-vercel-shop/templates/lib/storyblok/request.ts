// TEMPLATE (storyblok-shopify-vercel-shop skill): validates the signed query string the
// Storyblok Visual Editor appends to preview URLs. Used by the draft route and the optional site gate.
import crypto from "node:crypto";

// The Visual Editor signs preview URLs with sha1(space_id:preview_token:timestamp).
const EDITOR_TOKEN_MAX_AGE_SECONDS = 60 * 60;

export function isValidEditorRequest(request: Request): boolean {
  const previewToken = process.env.STORYBLOK_PREVIEW_TOKEN;
  if (!previewToken) return false;

  const params = new URL(request.url).searchParams;
  const spaceId = params.get("_storyblok_tk[space_id]");
  const timestamp = params.get("_storyblok_tk[timestamp]");
  const token = params.get("_storyblok_tk[token]");
  if (!spaceId || !timestamp || !token) return false;
  if (process.env.STORYBLOK_SPACE_ID && spaceId !== process.env.STORYBLOK_SPACE_ID) return false;

  const ageSeconds = Math.floor(Date.now() / 1000) - Number(timestamp);
  if (!Number.isFinite(ageSeconds) || ageSeconds > EDITOR_TOKEN_MAX_AGE_SECONDS) return false;

  const expected = crypto.createHash("sha1").update(`${spaceId}:${previewToken}:${timestamp}`).digest();
  const received = Buffer.from(token, "hex");
  return received.length === expected.length && crypto.timingSafeEqual(received, expected);
}
