// TEMPLATE (storyblok-shopify-vercel-shop skill): shared Storyblok types. Add one `*Blok` interface
// per component in your content model (keep field names identical to the Storyblok technical names).
import type { Story, StoryblokBlockComponentProps, StoryblokRichTextDoc } from "@storyblok/react";

export type StoryblokRegion = "ap" | "ca" | "cn" | "eu" | "us";
export type StoryblokVersion = "draft" | "published";
export type StoryblokStory = Story;

export interface StoryblokStoriesParams {
  excluding_slugs?: string;
  per_page?: number;
  starts_with?: string;
}

// Extra props StoryblokBlock forwards to every block; only the story's root content receives `fullSlug`.
export interface StoryblokBlockContext {
  fullSlug?: string;
}

// Props every registered block receives; spread `editable` on the root element for Visual Editor outlines.
export type BlokProps<T extends object> = StoryblokBlockComponentProps<T, StoryblokBlockContext>;

export interface StoryblokBlok {
  [field: string]: unknown;
  _editable?: string;
  _uid: string;
  component: string;
}

export interface StoryblokAsset {
  alt?: string | null;
  filename: string;
  focus?: string | null;
  id?: number | null;
  title?: string | null;
}

export interface StoryblokMultilink {
  anchor?: string;
  cached_url?: string;
  email?: string;
  linktype?: "asset" | "email" | "story" | "url";
  story?: { full_slug?: string; url?: string };
  target?: "_blank" | "_self";
  url?: string;
}

// Shopify field plugin value, or comma-separated handles from text fields / legacy content.
export type ShopifyPickerValue =
  | string
  | { items?: Array<{ handle?: string; id?: string; type?: string }>; plugin?: string }
  | null
  | undefined;

export interface PageBlok extends StoryblokBlok {
  body?: StoryblokBlok[];
  component: "page";
  seo_description?: string;
  seo_title?: string;
}

export interface RichTextBlok extends StoryblokBlok {
  component: "rich_text";
  text?: StoryblokRichTextDoc;
}

export interface ProductGridBlok extends StoryblokBlok {
  collection?: ShopifyPickerValue;
  component: "product_grid";
  headline?: string;
  limit?: number | string;
  products?: ShopifyPickerValue;
}
