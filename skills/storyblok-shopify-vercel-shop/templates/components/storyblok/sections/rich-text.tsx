// TEMPLATE (storyblok-shopify-vercel-shop skill): a section that resolves Shopify shortcodes
// ({free_shipping_threshold}, …) before rendering. See references/shortcodes.md.
import { StoryblokRichText } from "@storyblok/react";

import { Container } from "@/components/ui/container";
import { resolveShortcodes } from "@/lib/shortcodes/server";
import type { BlokProps, RichTextBlok } from "@/lib/storyblok/types";

export async function RichText({ block, editable }: BlokProps<RichTextBlok>) {
  const text = await resolveShortcodes(block.text);
  return (
    <Container {...editable} className="py-12">
      <div className="prose mx-auto max-w-3xl">{text ? <StoryblokRichText document={text} /> : null}</div>
    </Container>
  );
}
