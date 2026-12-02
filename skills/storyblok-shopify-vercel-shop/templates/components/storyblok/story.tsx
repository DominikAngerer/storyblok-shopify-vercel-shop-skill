// TEMPLATE (storyblok-shopify-vercel-shop skill): renders a story, mounting the Visual Editor bridge
// (StoryblokPreview from @storyblok/react/rsc) only in preview. Published pages render plain server output.
import { StoryblokPreview } from "@storyblok/react/rsc";

import { renderStoryAction } from "@/lib/storyblok/action";
import { isStoryblokPreview } from "@/lib/storyblok/server";
import type { StoryblokStory as Story } from "@/lib/storyblok/types";

import { StoryblokBlock } from "./registry";

export async function StoryblokStory({ story }: { story: Story }) {
  if (await isStoryblokPreview()) {
    return <StoryblokPreview renderContent={renderStoryAction} story={story} />;
  }
  return <StoryblokBlock block={story.content} fullSlug={story.full_slug} />;
}

// Suspense fallback; match the geometry of the first section to avoid layout shift.
export function StoryblokStorySkeleton() {
  return (
    <div aria-busy="true" className="grid">
      <div className="h-[36rem] animate-pulse bg-muted" />
    </div>
  );
}
