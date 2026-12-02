// TEMPLATE (storyblok-shopify-vercel-shop skill): cached Shopify values for shortcodes.
// `fetchShippingInfo` is yours to write: an Admin API read of the default delivery profile through a
// client-credentials app (scope read_shipping). Validate the GraphQL with Shopify's docs/AI Toolkit;
// see references/shortcodes.md for the shape and the query-cost gotcha.
import { cacheLife, cacheTag } from "next/cache";

import { CACHE_TAGS } from "@/lib/cache-tags";
import { fetchShippingInfo } from "@/lib/shopify/operations/shipping/server";

import { needsShortcodeValues, replaceShortcodesDeep, type ShortcodeValues } from "./index";

// Shopify sends no webhook for delivery profiles: the `hours` lifetime bounds staleness, and
// POST /api/revalidate?tag=shopify:shipping with `Authorization: Bearer $REVALIDATE_SECRET` (template route) refreshes now.
// Add `shipping: "shopify:shipping"` to CACHE_TAGS.
export async function getShortcodeValues(): Promise<ShortcodeValues> {
  "use cache: remote";
  cacheLife("hours");
  cacheTag(CACHE_TAGS.shipping);

  const info = await fetchShippingInfo();
  return {
    express_shipping: info.expressPrice ?? undefined,
    free_shipping_threshold: info.freeShippingThreshold ?? undefined,
    shipping_countries: info.countries ?? undefined,
    standard_shipping: info.standardPrice ?? undefined,
  };
}

// Reads Shopify only for content that needs it; on failure, tokens stay as typed.
export async function getShortcodeValuesFor(content: unknown): Promise<ShortcodeValues | null> {
  if (!needsShortcodeValues(content)) return null;
  return getShortcodeValues().catch((error: unknown) => {
    console.warn("[shortcodes] Shopify values unavailable; tokens stay as typed.", error);
    return null;
  });
}

export async function resolveShortcodes<T>(value: T): Promise<T> {
  const values = await getShortcodeValuesFor(value);
  return values ? replaceShortcodesDeep(value, values) : value;
}
