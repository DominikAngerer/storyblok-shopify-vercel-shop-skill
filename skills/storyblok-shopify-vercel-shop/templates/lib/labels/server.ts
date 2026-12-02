// TEMPLATE (storyblok-shopify-vercel-shop skill): cached labels from the Storyblok datasource `labels`.
// Read once per render on the server and pass plain strings to client components; never fetch labels
// in the browser. Written against vercel/shop 2026.11.x (Next.js 16.4, `cacheComponents: true`).
//
// Needs `CACHE_TAGS.storyblokDatasource` and the exported `apiHost`/`accessToken` from
// lib/storyblok/server.ts (both in that template).
// The signed webhook revalidates that tag on `entries_updated` / `entries_deleted`
// (references/webhook-and-policies.md).
import { cacheLife, cacheTag } from "next/cache";

import { CACHE_TAGS } from "@/lib/cache-tags";
// Optional: drop these two lines if the project has no shortcodes (references/shortcodes.md).
import { resolveShortcodes } from "@/lib/shortcodes/server";
import { accessToken, apiHost } from "@/lib/storyblok/server";

import { LABELS_DATASOURCE, mergeLabels } from "./index";
import type { Labels, StoryblokDatasourceEntriesResponse } from "./types";

// Datasource entries have no draft/published state (the endpoint takes no `version`): a saved entry is
// live for every token. Dev reads uncached so an edit shows on the next reload.
const IS_DEV = process.env.NODE_ENV === "development";
const PER_PAGE = 1000; // CDN maximum for datasource entries
const MAX_PAGES = 20;

// Uncached fetch of one datasource (all pages). With a dimension, an entry's `dimension_value` is null
// until an editor translates it; fall back to the default `value`.
export async function fetchDatasourceValues(datasource: string, dimension?: string): Promise<Record<string, string>> {
  const values: Record<string, string> = {};
  for (let page = 1; page <= MAX_PAGES; page++) {
    const url = new URL("/v2/cdn/datasource_entries", apiHost());
    url.searchParams.set("datasource", datasource);
    url.searchParams.set("token", accessToken("published"));
    url.searchParams.set("per_page", String(PER_PAGE));
    url.searchParams.set("page", String(page));
    if (dimension) url.searchParams.set("dimension", dimension);
    // No `cv`: the CDN redirects to the current cache version. Next.js caches the result below.
    const response = await fetch(url, { cache: "no-store" });
    if (response.status === 404) return values;
    if (!response.ok) {
      throw new Error(`Storyblok datasource ${datasource} responded ${response.status} ${response.statusText}`);
    }
    const { datasource_entries: entries = [] } = (await response.json()) as StoryblokDatasourceEntriesResponse;
    for (const entry of entries) values[entry.name] = (dimension && entry.dimension_value) || entry.value;
    if (entries.length < PER_PAGE) break;
  }
  return values;
}

async function getCachedDatasourceValues(datasource: string, dimension: string): Promise<Record<string, string>> {
  "use cache: remote";
  cacheLife("max");
  cacheTag(CACHE_TAGS.storyblok, CACHE_TAGS.storyblokDatasource(datasource));

  return fetchDatasourceValues(datasource, dimension || undefined);
}

const warned = new Set<string>();

function warnOnce(id: string, message: string): void {
  if (!IS_DEV || warned.has(id)) return;
  warned.add(id);
  console.warn(`[labels] ${message}`);
}

// Every key always has a string: Storyblok value, else the code default. Storyblok being unreachable or
// the datasource not existing yet renders the defaults; it never breaks a page.
// `dimension` is a datasource dimension code such as "de" (one per language or market).
export async function getLabels(dimension?: string): Promise<Labels> {
  let values: Record<string, string> = {};
  try {
    values = IS_DEV
      ? await fetchDatasourceValues(LABELS_DATASOURCE, dimension)
      : await getCachedDatasourceValues(LABELS_DATASOURCE, dimension ?? "");
  } catch (error) {
    console.warn("[labels] Storyblok datasource unavailable; rendering code defaults.", error);
  }

  const { labels, missing, unknown } = mergeLabels(values);
  if (missing.length) {
    warnOnce(
      `missing:${dimension ?? ""}`,
      `${missing.length} key(s) not in the "${LABELS_DATASOURCE}" datasource, using defaults: ${missing.join(", ")}. ` +
        "Run scripts/storyblok-labels-sync.mjs.",
    );
  }
  if (unknown.length) {
    warnOnce(`unknown:${dimension ?? ""}`, `Datasource keys without a default in code (ignored): ${unknown.join(", ")}`);
  }

  // Labels may contain shortcodes ("Free shipping over {free_shipping_threshold}"); Shopify is only
  // called when one is present. `{count}`-style placeholders stay for `label()`/`plural()`.
  return resolveShortcodes(labels);
}
