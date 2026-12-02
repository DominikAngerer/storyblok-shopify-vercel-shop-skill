// TEMPLATE (storyblok-shopify-vercel-shop skill): published, routable story slugs for proxy.ts, read from
// Storyblok's CDN Links API. Proxy has no "use cache" scope (directives are not applied there), so the set
// lives in module memory per instance with a short TTL and fails open. Wire-up: references/app-wiring.md.
import { isRoutableStorySlug } from "@/lib/storyblok";
import { accessToken, apiHost } from "@/lib/storyblok/server";

interface StoryblokLink {
  is_folder: boolean;
  published: boolean;
  slug: string;
}

interface RoutableSlugCache {
  fetchedAt: number;
  slugs: Set<string>;
}

// Proxy has no "use cache" scope, so slugs live in module memory per instance; webhooks cannot purge it.
const FRESH_MS = 60_000;
const MAX_STALE_MS = 10 * 60_000;
const RETRY_MS = 10_000;
const FETCH_TIMEOUT_MS = 2_000;
const PER_PAGE = 1000;

let cache: RoutableSlugCache | undefined;
let lastAttemptAt = 0;
let refreshing: Promise<RoutableSlugCache | undefined> | undefined;

export function normalizeStorySlug(fullSlug: string): string {
  return fullSlug.replace(/^\/+|\/+$/g, "").toLowerCase();
}

async function fetchRoutableStorySlugs(): Promise<Set<string>> {
  const slugs = new Set<string>();
  for (let page = 1; ; page++) {
    const url = new URL("/v2/cdn/links", apiHost());
    url.searchParams.set("token", accessToken("published"));
    url.searchParams.set("version", "published");
    url.searchParams.set("per_page", String(PER_PAGE));
    url.searchParams.set("page", String(page));
    const response = await fetch(url, {
      cache: "no-store",
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
    if (!response.ok) throw new Error(`Storyblok links responded ${response.status}`);
    const { links } = (await response.json()) as { links: Record<string, StoryblokLink> };
    for (const link of Object.values(links)) {
      const slug = normalizeStorySlug(link.slug);
      if (link.published && !link.is_folder && isRoutableStorySlug(slug)) slugs.add(slug);
    }
    const total = Number(response.headers.get("total"));
    if (!Number.isFinite(total) || page * PER_PAGE >= total) return slugs;
  }
}

function refresh(now: number): Promise<RoutableSlugCache | undefined> {
  lastAttemptAt = now;
  refreshing ??= fetchRoutableStorySlugs()
    .then((slugs) => (cache = { fetchedAt: Date.now(), slugs }))
    .catch(() => undefined)
    .finally(() => {
      refreshing = undefined;
    });
  return refreshing;
}

// Published routable story slugs, or null when unknown so callers fail open; stale sets refresh in the background.
export async function getRoutableStorySlugs({
  now = Date.now(),
  waitUntil,
}: {
  now?: number;
  waitUntil: (promise: Promise<unknown>) => void;
}): Promise<Set<string> | null> {
  const age = cache ? now - cache.fetchedAt : Infinity;
  if (age < FRESH_MS) return cache!.slugs;

  if (!refreshing && now - lastAttemptAt < RETRY_MS) {
    return age < MAX_STALE_MS ? cache!.slugs : null;
  }
  const pending = refresh(now);
  if (age < MAX_STALE_MS) {
    waitUntil(pending);
    return cache!.slugs;
  }
  return (await pending)?.slugs ?? null;
}
