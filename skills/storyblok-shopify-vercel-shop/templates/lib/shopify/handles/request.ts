// TEMPLATE (storyblok-shopify-vercel-shop skill): decides which /products/<handle> and /collections/<handle>
// requests proxy.ts answers with a real 404. Wire-up: references/app-wiring.md, "Real 404 status".
import { createProxyCache } from "@/lib/proxy/request";
import {
  fetchCollectionHandles,
  fetchProductHandles,
} from "@/lib/shopify/operations/handles/server";

export type ShopifyHandleKind = "collections" | "products";

export type RoutableShopifyHandles = Record<ShopifyHandleKind, Set<string>>;

const FETCH_TIMEOUT_MS = 2_000;

const RESOURCE_PATH = /^\/(collections|products)\/([^/]+)$/;

// Collections resolve case-insensitively in Shopify, so handles compare lowercased and never 404 a page that renders.
function normalizeHandle(handle: string): string {
  return handle.toLowerCase();
}

// The handle app/products/[handle] or app/collections/[handle] would look up for a page request, or null.
export function getShopifyResourceHandle(
  request: Request,
): { handle: string; kind: ShopifyHandleKind } | null {
  if (request.method !== "GET" && request.method !== "HEAD") return null;
  const match = RESOURCE_PATH.exec(new URL(request.url).pathname);
  if (!match) return null;
  try {
    return {
      handle: normalizeHandle(decodeURIComponent(match[2])),
      kind: match[1] as ShopifyHandleKind,
    };
  } catch {
    return null;
  }
}

async function fetchRoutableShopifyHandles(): Promise<RoutableShopifyHandles> {
  const signal = AbortSignal.timeout(FETCH_TIMEOUT_MS);
  const [collections, products] = await Promise.all([
    fetchCollectionHandles({ signal }),
    fetchProductHandles({ signal }),
  ]);
  return {
    collections: new Set(collections.map(normalizeHandle)),
    products: new Set(products.map(normalizeHandle)),
  };
}

// Product and collection handles published to this storefront's channel, or null when unknown so callers fail open.
export const getRoutableShopifyHandles = createProxyCache({
  freshMs: 60_000,
  load: fetchRoutableShopifyHandles,
  maxStaleMs: 10 * 60_000,
  retryMs: 10_000,
});
