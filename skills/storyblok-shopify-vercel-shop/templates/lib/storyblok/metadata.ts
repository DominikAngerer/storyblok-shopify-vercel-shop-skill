// TEMPLATE (storyblok-shopify-vercel-shop skill): page metadata from a story's SEO fields, using the
// vercel/shop SEO helpers (lib/seo: buildAlternates, buildOpenGraph; check their current signatures).
// Shortcodes in seo_title/seo_description resolve against live Shopify values.
import type { Metadata } from "next";

import { buildAlternates, buildOpenGraph } from "@/lib/seo";
import { resolveShortcodes } from "@/lib/shortcodes/server";

import { storyPath } from "./index";
import type { StoryblokStory } from "./types";

export async function buildStoryMetadata(rawStory: StoryblokStory): Promise<Metadata> {
  const story = await resolveShortcodes(rawStory);
  const content = story.content as { intro?: string; seo_description?: string; seo_title?: string; title?: string };
  const pathname = storyPath(story.full_slug);
  const title = content.seo_title || content.title || story.name;
  const description = content.seo_description || content.intro || undefined;
  return {
    alternates: buildAlternates({ pathname }),
    description,
    openGraph: buildOpenGraph({ description, title, type: "website", url: pathname }),
    title: { absolute: title },
  };
}
