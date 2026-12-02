"use server";

// TEMPLATE (storyblok-shopify-vercel-shop skill): Server Action that re-renders the live story the
// Visual Editor sends on every keystroke. Server Actions are public endpoints: validate input with zod
// and refuse to render outside draft mode (dev always previews; see lib/storyblok/server.ts).
import { draftMode } from "next/headers";
import { createElement, type ReactNode } from "react";
import { z } from "zod";

import { StoryblokBlock } from "@/components/storyblok/registry";

// Only the content tree is rendered, so the rest of the story stays loose.
const LIVE_STORY = z.looseObject({
  content: z.looseObject({ _uid: z.string(), component: z.string() }),
  full_slug: z.string(),
});

export async function renderStoryAction(story: unknown): Promise<ReactNode> {
  const parsed = LIVE_STORY.parse(story);
  if (process.env.NODE_ENV !== "development" && !(await draftMode()).isEnabled) {
    throw new Error("Live editing requires draft mode.");
  }
  return createElement(StoryblokBlock, { block: parsed.content, fullSlug: parsed.full_slug });
}
