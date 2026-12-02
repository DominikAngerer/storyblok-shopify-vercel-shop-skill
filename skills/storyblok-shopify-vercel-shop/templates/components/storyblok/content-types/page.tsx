// TEMPLATE (storyblok-shopify-vercel-shop skill): the `page` content type renders its body sections.
import { StoryblokBlock } from "@/components/storyblok/registry";
import type { BlokProps, PageBlok } from "@/lib/storyblok/types";

export function PageContent({ block, editable }: BlokProps<PageBlok>) {
  return (
    <div {...editable} className="grid">
      {(block.body ?? []).map((section) => (
        <StoryblokBlock key={section._uid} block={section} />
      ))}
    </div>
  );
}
