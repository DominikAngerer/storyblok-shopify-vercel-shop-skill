// TEMPLATE (storyblok-shopify-vercel-shop skill): loads the Shopify products a story shows, using the
// same cached `get*` reads as the HTML sections so Markdown prices and availability match the page.
// Function names below are from vercel/shop 2026.11.x; check lib/product/server.ts and
// lib/collections/server.ts in the installed template.
import { getCollectionResults } from "@/lib/collections/server";
import { getProduct } from "@/lib/product/server";

import { collectProductRefs, type MarkdownProduct, type StoryProducts } from "./index";

async function loadRef(ref: ReturnType<typeof collectProductRefs>[number]): Promise<MarkdownProduct[]> {
  if (ref.handles.length > 0) {
    const products = await Promise.all(ref.handles.slice(0, ref.limit).map((handle) => getProduct({ handle })));
    return products.filter((product) => product !== undefined) as MarkdownProduct[];
  }
  if (!ref.collection) return [];
  return (await getCollectionResults({ handle: ref.collection })).products.slice(0, ref.limit) as MarkdownProduct[];
}

export async function loadStoryProducts(content: unknown): Promise<StoryProducts> {
  const refs = collectProductRefs(content);
  const entries = await Promise.all(refs.map(async (ref) => [ref.uid, await loadRef(ref).catch(() => [])] as const));
  return Object.fromEntries(entries);
}
