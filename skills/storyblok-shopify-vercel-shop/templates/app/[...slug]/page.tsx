// TEMPLATE (storyblok-shopify-vercel-shop skill): catch-all route that renders every routable story at
// its full slug. App routes (/products, /collections, /search, /cart, /account, /api, …) win over the
// catch-all, so Shopify routes keep working. Adapt PageProps typing to the installed Next.js version.
// The notFound() calls below run after the prerendered shell has streamed with status 200; proxy.ts
// answers unknown slugs with a real 404 before that (references/app-wiring.md, "Real 404 status").
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { StoryblokStory, StoryblokStorySkeleton } from "@/components/storyblok/story";
import { isRoutableStorySlug } from "@/lib/storyblok";
import { buildStoryMetadata } from "@/lib/storyblok/metadata";
import { CONFIG_SLUG, getStories, getStory, isStoryblokPreview } from "@/lib/storyblok/server";

// With cacheComponents, a dynamic route needs at least one static param even when Storyblok is
// empty or unreachable at build time; the placeholder renders 404.
const PLACEHOLDER = "__placeholder__";

export async function generateStaticParams() {
  try {
    const stories = await getStories({ excluding_slugs: "home" });
    const slugs = stories.map((story) => story.full_slug).filter(isRoutableStorySlug);
    return slugs.length > 0 ? slugs.map((slug) => ({ slug: slug.split("/") })) : [{ slug: [PLACEHOLDER] }];
  } catch {
    return [{ slug: [PLACEHOLDER] }];
  }
}

export async function generateMetadata({ params }: PageProps<"/[...slug]">): Promise<Metadata> {
  const { slug } = await params;
  if (slug[0] === PLACEHOLDER) return {};
  const story = await getStory(slug.join("/")).catch(() => null);
  return story ? buildStoryMetadata(story) : {};
}

export default function StoryblokPage({ params }: PageProps<"/[...slug]">) {
  return (
    <Suspense fallback={<StoryblokStorySkeleton />}>
      <StoryblokPageContent params={params} />
    </Suspense>
  );
}

async function StoryblokPageContent({ params }: Pick<PageProps<"/[...slug]">, "params">) {
  const { slug } = await params;
  if (slug[0] === PLACEHOLDER) notFound();
  const fullSlug = slug.map(decodeURIComponent).join("/");
  if (!isRoutableStorySlug(fullSlug) && fullSlug !== CONFIG_SLUG) notFound();
  const story = await getStory(fullSlug);
  if (!story) notFound();
  // The config story only renders for editors previewing it in the Visual Editor.
  if (story.full_slug === CONFIG_SLUG && !(await isStoryblokPreview())) notFound();
  return <StoryblokStory story={story} />;
}
