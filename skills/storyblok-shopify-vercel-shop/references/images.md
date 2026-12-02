# Images: Storyblok Image Service and Shopify CDN

Images never go through Vercel's image optimizer. A `next/image` custom loader asks each CDN for the exact `srcset` width; both CDNs negotiate WebP/AVIF from the `Accept` header and never upscale. Template: [../templates/lib/media/index.ts](../templates/lib/media/index.ts).

## Setup

`next.config.ts`:

```ts
images: {
  // keep the template's deviceSizes / imageSizes
  loader: "custom",
  loaderFile: "./lib/media/index.ts",
  remotePatterns: [
    { hostname: "a.storyblok.com", protocol: "https" },   // EU; add a-us.storyblok.com etc. for other regions
    { hostname: "cdn.shopify.com", protocol: "https" },
  ],
},
```

Drop template options that only apply to the built-in optimizer (`minimumCacheTTL`, `unoptimized`). vercel/shop keeps `lib/media/` for shared media types, so the loader as `lib/media/index.ts` fits its layout.

## URL rules

| Source | Loader output |
| --- | --- |
| Storyblok `https://a.storyblok.com/f/<space>/<w>x<h>/<hash>/<name>.jpg` | `<asset>/m/<min(width, w)>x0/filters:quality(<q>)` |
| Storyblok without size in path | `<asset>/m/<width>x0/filters:quality(<q>):no_upscale()` |
| Storyblok GIF | `<asset>/m/<width>x0` (other filters break GIFs) |
| Storyblok SVG or already `/m/` | unchanged |
| `cdn.shopify.com` | `?width=<width>` |
| anything else | unchanged (unresized) |

## Component rules

- Use `next/image` with reserved dimensions: Storyblok URLs encode `<width>x<height>` (`getAssetDimensions`); fall back to `fill` inside a sized container.
- Follow the template's `sizes` convention; don't add `unoptimized` per image.
- Preload/eager only the LCP image (hero). Use the asset's `alt` field; decorative images get `alt=""`.
- Brand artwork belongs in Storyblok assets (an asset folder) rather than `public/`, so editors can swap it.
- Respect Storyblok focal points (`asset.focus`) with `object-position` when cropping.
