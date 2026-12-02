// TEMPLATE (storyblok-shopify-vercel-shop skill): shown for blocks without a registered component.
import type { BlokProps, StoryblokBlok } from "@/lib/storyblok/types";

// Only draft content carries `_editable`, so unknown blocks stay invisible on the published site.
export function UnknownBlok({ block, editable }: BlokProps<StoryblokBlok>) {
  if (!block._editable) return null;
  return (
    <div {...editable} className="m-6 rounded-xl border-2 border-dashed p-6 text-center font-mono text-xs">
      No component registered for “{block.component}”
    </div>
  );
}
