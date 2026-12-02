// TEMPLATE (storyblok-shopify-vercel-shop skill): starting point, not a drop-in file.
// Written against vercel/shop 2026.11.x: Next.js 16.4 with `cacheComponents: true`, React 19.3,
// @storyblok/react 8.0. Before applying, read the project's AGENTS.md, the cache docs under
// node_modules/next/dist/docs/, and adapt imports, cache directives, and names to the installed versions.
//
// Add to lib/cache-tags/index.ts:
//   storyblok: "storyblok",
//   storyblokStory: (fullSlug: string) => `storyblok:${fullSlug}`,
//   storyblokDatasource: (slug: string) => `storyblok:datasource:${slug}`,   // labels (lib/labels/server.ts)
import { cacheLife, cacheTag } from "next/cache";
import { draftMode } from "next/headers";

import { CACHE_TAGS } from "@/lib/cache-tags";

import { isRoutableStorySlug } from "./index";
import type { StoryblokRegion, StoryblokStoriesParams, StoryblokStory, StoryblokVersion } from "./types";

const API_HOSTS: Record<StoryblokRegion, string> = {
  ap: "https://api-ap.storyblok.com",
  ca: "https://api-ca.storyblok.com",
  cn: "https://app.storyblokchina.cn",
  eu: "https://api.storyblok.com",
  us: "https://api-us.storyblok.com",
};

export const CONFIG_SLUG = "config";

// Next.js sets the draft-mode cookie SameSite=Lax in development, so the Visual Editor iframe
// (a cross-site context) never sends it; local dev therefore always reads fresh drafts.
const IS_DEV_PREVIEW = process.env.NODE_ENV === "development";

export function apiHost(): string {
  const region = (process.env.STORYBLOK_REGION ?? "eu") as StoryblokRegion;
  return API_HOSTS[region] ?? API_HOSTS.eu;
}

export function accessToken(version: StoryblokVersion): string {
  const token =
    version === "draft"
      ? process.env.STORYBLOK_PREVIEW_TOKEN
      : (process.env.STORYBLOK_PUBLIC_TOKEN ?? process.env.STORYBLOK_PREVIEW_TOKEN);
  if (!token) throw new Error("Set STORYBLOK_PREVIEW_TOKEN or STORYBLOK_PUBLIC_TOKEN.");
  return token;
}

// Uncached fetch: Next.js caching happens in the `get*` wrappers below, keyed by cache tags.
async function fetchStoryblok<T>(
  path: string,
  version: StoryblokVersion,
  params: Record<string, number | string | undefined> = {},
): Promise<T | null> {
  const url = new URL(`/v2/cdn/${path}`, apiHost());
  url.searchParams.set("token", accessToken(version));
  url.searchParams.set("version", version);
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined) url.searchParams.set(key, String(value));
  }
  const response = await fetch(url, { cache: "no-store" });
  if (response.status === 404) return null;
  if (!response.ok) {
    throw new Error(`Storyblok ${path} responded ${response.status} ${response.statusText}`);
  }
  return (await response.json()) as T;
}

function normalizeSlug(fullSlug: string): string {
  return fullSlug.replace(/^\/+|\/+$/g, "") || "home";
}

export async function fetchStory(fullSlug: string, version: StoryblokVersion): Promise<StoryblokStory | null> {
  const path = normalizeSlug(fullSlug).split("/").map(encodeURIComponent).join("/");
  const data = await fetchStoryblok<{ story: StoryblokStory }>(`stories/${path}`, version);
  return data?.story ?? null;
}

export async function fetchStories(
  params: StoryblokStoriesParams,
  version: StoryblokVersion,
): Promise<StoryblokStory[]> {
  const data = await fetchStoryblok<{ stories: StoryblokStory[] }>("stories", version, {
    per_page: 100,
    ...params,
  });
  return data?.stories ?? [];
}

// True when blocks carry `_editable` markers and the page should mount the Visual Editor bridge.
export async function isStoryblokPreview(): Promise<boolean> {
  if (IS_DEV_PREVIEW) return true;
  return (await draftMode()).isEnabled;
}

export async function getStory(fullSlug: string): Promise<StoryblokStory | null> {
  const slug = normalizeSlug(fullSlug);
  if (IS_DEV_PREVIEW) return fetchStory(slug, "draft");
  return getCachedStory(slug);
}

async function getCachedStory(fullSlug: string): Promise<StoryblokStory | null> {
  "use cache: remote";
  cacheLife("max");
  cacheTag(CACHE_TAGS.storyblok, CACHE_TAGS.storyblokStory(fullSlug));

  // In draft mode Next.js re-executes this scope per request without storing the result.
  const { isEnabled } = await draftMode();
  return fetchStory(fullSlug, isEnabled ? "draft" : "published");
}

// Published listings only: generateStaticParams calls this at build time, where draft mode is unavailable.
export async function getStories(params: StoryblokStoriesParams): Promise<StoryblokStory[]> {
  "use cache: remote";
  cacheLife("max");
  cacheTag(CACHE_TAGS.storyblok);

  const stories = await fetchStories(params, "published");
  for (const story of stories) cacheTag(CACHE_TAGS.storyblokStory(story.full_slug));
  return stories;
}

// Global chrome (nav, footer, announcement, error copy) lives in one `site_config` story.
export async function getConfig<T = Record<string, unknown>>(): Promise<{ config: T; story: StoryblokStory } | null> {
  const story = await getStory(CONFIG_SLUG);
  if (story?.content.component !== "site_config") return null;
  return { config: story.content as unknown as T, story };
}

// Editorial content for a Shopify product lives at products/<handle>; Shopify still owns every commerce fact.
export async function getProductStory(handle: string): Promise<StoryblokStory | null> {
  const story = await getStory(`products/${handle}`);
  return story?.content.component === "product_content" ? story : null;
}

export async function getCollectionStory(handle: string): Promise<StoryblokStory | null> {
  const story = await getStory(`collections/${handle}`);
  return story?.content.component === "collection_content" ? story : null;
}

// Published stories that render as their own page (sitemap, llms.txt, generateStaticParams).
export async function getRoutableStories(): Promise<StoryblokStory[]> {
  const stories = await getStories({});
  return stories.filter((story) => isRoutableStorySlug(story.full_slug));
}
