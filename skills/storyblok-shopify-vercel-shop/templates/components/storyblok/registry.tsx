// TEMPLATE (storyblok-shopify-vercel-shop skill): maps Storyblok technical component names to React
// components with @storyblok/react 8's defineStoryblokBlocks (check
// node_modules/@storyblok/react/dist/docs/reference.md for the installed API).
// Every content type and section in the content model needs an entry here; nested-only elements
// (button, nav_link, faq_item, …) render inside their parents and don't need one.
import { defineStoryblokBlocks } from "@storyblok/react";

import type { StoryblokBlockContext } from "@/lib/storyblok/types";

import { PageContent } from "./content-types/page";
import { UnknownBlok } from "./fallback";
import { RichText } from "./sections/rich-text";

export const { StoryblokBlock } = defineStoryblokBlocks<StoryblokBlockContext>(() => ({
  components: {
    page: PageContent,
    rich_text: RichText,
    // collection_content: CollectionHero,
    // cta_banner: CtaBanner,
    // doc_page: DocPageContent,
    // feature_list: FeatureList,
    // hero: Hero,
    // image_gallery: ImageGallery,
    // product_content: ProductContent,
    // product_grid: ProductGrid,
    // site_config: SiteConfigPreview,
  },
  fallback: UnknownBlok,
  warnings: process.env.NODE_ENV === "development",
}));
