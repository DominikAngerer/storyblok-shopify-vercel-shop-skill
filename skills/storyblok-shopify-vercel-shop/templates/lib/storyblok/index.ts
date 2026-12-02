// TEMPLATE (storyblok-shopify-vercel-shop skill): universal helpers (safe in server and client code).
import type { ShopifyPickerValue, StoryblokAsset, StoryblokMultilink } from "./types";

// Stories whose full_slug is not their storefront path.
const STORY_PATHS: Record<string, string> = { home: "/" };

// Global config and commerce-attached folders never render as pages of their own:
// products/<handle> and collections/<handle> render inside the Shopify product/collection routes.
const UNROUTABLE_SLUGS = new Set(["config"]);
const UNROUTABLE_PREFIXES = ["collections/", "products/"];

export function isRoutableStorySlug(fullSlug: string): boolean {
  return !UNROUTABLE_SLUGS.has(fullSlug) && !UNROUTABLE_PREFIXES.some((prefix) => fullSlug.startsWith(prefix));
}

export function storyPath(fullSlug: string): string {
  const slug = fullSlug.replace(/^\/+|\/+$/g, "");
  return STORY_PATHS[slug] ?? `/${slug}`;
}

export function resolveLink(link: StoryblokMultilink | null | undefined): string | null {
  if (!link) return null;
  switch (link.linktype) {
    case "email":
      return link.email ? `mailto:${link.email}` : null;
    case "story": {
      const slug = link.story?.full_slug ?? link.cached_url;
      if (!slug) return null;
      return `${storyPath(slug)}${link.anchor ? `#${link.anchor}` : ""}`;
    }
    default:
      return link.url || link.cached_url || null;
  }
}

export function isExternalHref(href: string): boolean {
  return /^(https?:)?\/\//.test(href) || href.startsWith("mailto:");
}

// Shopify picker fields hold `{ plugin, items }` (Storyblok Shopify field plugin) or, for text
// fields and legacy content, comma-separated handles. Always read them through this function.
export function parseShopifyHandles(value: ShopifyPickerValue): string[] {
  if (!value) return [];
  if (typeof value === "string") {
    return value
      .split(",")
      .map((handle) => handle.trim())
      .filter(Boolean);
  }
  return (value.items ?? []).flatMap((item) => (item.handle ? [item.handle] : []));
}

export function hasAsset(asset: StoryblokAsset | null | undefined): asset is StoryblokAsset {
  return Boolean(asset?.filename);
}

// Storyblok asset URLs encode intrinsic size as /f/<space>/<width>x<height>/<hash>/<name>.
export function getAssetDimensions(asset: StoryblokAsset): { height: number; width: number } | null {
  const match = asset.filename.match(/\/(\d+)x(\d+)\//);
  return match ? { height: Number(match[2]), width: Number(match[1]) } : null;
}
