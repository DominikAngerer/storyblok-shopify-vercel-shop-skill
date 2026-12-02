// TEMPLATE (storyblok-shopify-vercel-shop skill): validates the signed query string the
// Storyblok Visual Editor appends to preview URLs (draft route, optional site gate), and decides which
// requests proxy.ts checks for a real 404 (see references/app-wiring.md, "Real 404 status").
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

// App routes that win over app/[...slug]. Derive this from YOUR app/ tree (`next build` prints it) and keep
// it in sync: a route missing here answers 404 from proxy.ts.
const APP_ROUTE_PATTERNS = [
  /^\/(?:_next|_vercel|\.well-known|account|agent|api|eve|icons|md|og|sitemap)(?:\/|$)/,
  /^\/(?:cart|collections|llms\.txt|search|sitemap\.xml)$/,
  /^\/(?:blogs|collections|pages|policies|products)\/[^/]+$/,
  /^\/blogs\/[^/]+\/[^/]+$/,
];

// Static files, metadata images, and plugin rewrites (BotID serves under a UUID segment) never reach the catch-all.
const NON_STORY_PATHS = [
  /\.[^/]+$/,
  /\/(?:apple-icon|icon|opengraph-image|twitter-image)(?:-[^/]+)?$/,
  /^\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}(?:\/|$)/i,
];

const DRAFT_MODE_COOKIE = "__prerender_bypass";

// The story slug app/[...slug] would render for a page request, or null for paths another route serves.
export function getCatchAllStorySlug(request: Request): string | null {
  if (request.method !== "GET" && request.method !== "HEAD") return null;
  const { pathname } = new URL(request.url);
  if (pathname === "/") return null;
  if ([...APP_ROUTE_PATTERNS, ...NON_STORY_PATHS].some((pattern) => pattern.test(pathname))) return null;
  try {
    return pathname.split("/").filter(Boolean).map(decodeURIComponent).join("/");
  } catch {
    return null;
  }
}

// Editors see drafts and unpublished stories: Visual Editor links, draft mode, and local dev (which
// always reads drafts, see IS_DEV_PREVIEW in server.ts) never 404 early.
export function isStoryblokPreviewRequest(request: Request): boolean {
  if (process.env.NODE_ENV === "development") return true;
  const { pathname, searchParams } = new URL(request.url);
  if (pathname === "/api/storyblok/draft") return true;
  if ([...searchParams.keys()].some((key) => key.startsWith("_storyblok"))) return true;
  const cookie = request.headers.get("cookie") ?? "";
  return cookie.split(";").some((part) => part.trim().startsWith(`${DRAFT_MODE_COOKIE}=`));
}
