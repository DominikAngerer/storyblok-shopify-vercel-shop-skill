// TEMPLATE (storyblok-shopify-vercel-shop skill): next/image custom loader.
// Storyblok's Image Service and Shopify's CDN resize at the edge and negotiate WebP/AVIF from the
// `Accept` header, so nothing goes through /_next/image (no Vercel image optimization usage).
//
// next.config.ts:
//   images: {
//     loader: "custom",
//     loaderFile: "./lib/media/index.ts",
//     remotePatterns: [
//       { hostname: "a.storyblok.com", protocol: "https" },   // add a-us / a2 hosts for your region
//       { hostname: "cdn.shopify.com", protocol: "https" },
//     ],
//     // keep the template's deviceSizes/imageSizes
//   },
// Remove `unoptimized` and `minimumCacheTTL` if the template set them: they don't apply to a custom loader.
import type { ImageLoaderProps } from "next/image";

const SHOPIFY_CDN_HOST = "cdn.shopify.com";
const STORYBLOK_ASSET_HOST = /^a2?(?:-[a-z]+)?\.storyblok\.com$/;
const STORYBLOK_ORIGINAL_WIDTH = /^\/f\/\d+\/(\d+)x\d+\//;

export default function imageLoader({ quality, src, width }: ImageLoaderProps): string {
  let url: URL;
  try {
    url = new URL(src);
  } catch {
    return src;
  }
  if (STORYBLOK_ASSET_HOST.test(url.hostname)) return storyblokImageUrl(url, width, quality);
  if (url.hostname === SHOPIFY_CDN_HOST) {
    // Shopify never upscales past the original.
    url.searchParams.set("width", String(width));
    return url.href;
  }
  // Other hosts render unresized.
  return src;
}

function storyblokImageUrl(url: URL, width: number, quality = 75): string {
  const asset = `${url.origin}${url.pathname}`;
  // Already transformed, or SVG (the Image Service doesn't rasterize SVGs): serve as is.
  if (url.pathname.includes("/m/") || /\.svg$/i.test(url.pathname)) return asset;
  const originalWidth = Number(url.pathname.match(STORYBLOK_ORIGINAL_WIDTH)?.[1]);
  const size = originalWidth > 0 ? Math.min(width, originalWidth) : width;
  // The Image Service only resizes GIFs; other filters break them.
  if (/\.gif$/i.test(url.pathname)) return `${asset}/m/${size}x0`;
  const filters = originalWidth > 0 ? `quality(${quality})` : `quality(${quality}):no_upscale()`;
  return `${asset}/m/${size}x0/filters:${filters}`;
}
