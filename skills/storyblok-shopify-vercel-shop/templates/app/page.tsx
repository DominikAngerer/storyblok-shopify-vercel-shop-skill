// TEMPLATE (storyblok-shopify-vercel-shop skill): replaces the vercel/shop home page with the
// Storyblok story `home`. Keep the template's static-shell + Suspense pattern (see the build-shop skill).
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { StoryblokStory, StoryblokStorySkeleton } from "@/components/storyblok/story";
import { buildStoryMetadata } from "@/lib/storyblok/metadata";
import { getStory } from "@/lib/storyblok/server";

const HOME_SLUG = "home";

export async function generateMetadata(): Promise<Metadata> {
  const story = await getStory(HOME_SLUG).catch(() => null);
  return story ? buildStoryMetadata(story) : {};
}

export default function HomePage() {
  return (
    <Suspense fallback={<StoryblokStorySkeleton />}>
      <HomeStory />
    </Suspense>
  );
}

async function HomeStory() {
  const story = await getStory(HOME_SLUG);
  if (!story) notFound();
  return <StoryblokStory story={story} />;
}

