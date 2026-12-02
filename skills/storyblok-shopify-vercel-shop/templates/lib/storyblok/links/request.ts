// TEMPLATE (storyblok-shopify-vercel-shop skill): published, routable story slugs for proxy.ts, read from
// Storyblok's CDN Links API. Proxy has no "use cache" scope (directives are not applied there), so the set
// lives in module memory per instance with a short TTL and fails open. Wire-up: references/app-wiring.md.
import { createProxyCache } from "@/lib/proxy/request";
import { isRoutableStorySlug } from "@/lib/storyblok";
import { accessToken, apiHost } from "@/lib/storyblok/server";

interface StoryblokLink {
  is_folder: boolean;
  published: boolean;
  slug: string;
}

const FETCH_TIMEOUT_MS = 2_000;
const PER_PAGE = 1000;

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

// Published routable story slugs, or null when unknown so callers fail open.
export const getRoutableStorySlugs = createProxyCache({
  freshMs: 60_000,
  load: fetchRoutableStorySlugs,
  maxStaleMs: 10 * 60_000,
  retryMs: 10_000,
});
