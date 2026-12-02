// TEMPLATE (storyblok-shopify-vercel-shop skill): Markdown renderer skeleton for Storyblok stories.
// Rule: a section block or content type is not done until it renders here. Unknown blocks render
// nothing, so a missing case silently drops content from agents; add a case for every component.
// Uses the template's escapeMarkdown/markdownFrontmatter helpers from lib/markdown and shopConfig.
import { shopConfig } from "@/lib/config";
import { escapeMarkdown, markdownFrontmatter } from "@/lib/markdown";
import { formatPrice } from "@/lib/money";
import { replaceShortcodesDeep, type ShortcodeValues } from "@/lib/shortcodes";
import { parseShopifyHandles, resolveLink, storyPath } from "@/lib/storyblok";
import type { StoryblokBlok, StoryblokStory } from "@/lib/storyblok/types";

// Products a block shows, keyed by the block's `_uid`, loaded with the same cached reads as the HTML.
export type MarkdownProduct = { availableForSale: boolean; handle: string; price: Parameters<typeof formatPrice>[0]; title: string };
export type StoryProducts = Record<string, MarkdownProduct[]>;

interface RichTextNode {
  attrs?: Record<string, unknown>;
  content?: RichTextNode[];
  marks?: Array<{ attrs?: Record<string, unknown>; type: string }>;
  text?: string;
  type: string;
}

interface State {
  hasH1: boolean;
  products: StoryProducts;
}

const blocks = (parts: Array<string | null | undefined | false>) =>
  parts.filter((part): part is string => typeof part === "string" && part.trim() !== "").join("\n\n");

const oneLine = (text: unknown) => escapeMarkdown(String(text ?? "").replace(/\s+/g, " ").trim());

function absoluteHref(href: string | null | undefined): string | null {
  if (!href) return null;
  if (/^(https?:|mailto:|tel:)/i.test(href)) return href;
  return href.startsWith("/") && !href.startsWith("//") ? new URL(href, shopConfig.site.url).toString() : null;
}

function link(label: string, href: string | null | undefined): string {
  const url = absoluteHref(href);
  return url ? `[${escapeMarkdown(label)}](${url})` : escapeMarkdown(label);
}

function heading(state: State, text: unknown): string {
  if (state.hasH1) return `## ${oneLine(text)}`;
  state.hasH1 = true;
  return `# ${oneLine(text)}`;
}

// Minimal rich text → Markdown. Extend for tables, images, and embedded bloks you allow.
export function richTextToMarkdown(node: RichTextNode | undefined): string {
  if (!node) return "";
  const inline = (nodes: RichTextNode[] = []): string =>
    nodes
      .map((child) => {
        if (child.type === "hard_break") return "  \n";
        if (child.type !== "text") return inline(child.content);
        return (child.marks ?? []).reduce((text, mark) => {
          if (mark.type === "bold") return `**${text}**`;
          if (mark.type === "italic") return `*${text}*`;
          if (mark.type === "code") return `\`${text}\``;
          if (mark.type === "link") {
            const href = absoluteHref(typeof mark.attrs?.href === "string" ? mark.attrs.href : null);
            return href ? `[${text}](${href})` : text;
          }
          return text;
        }, escapeMarkdown(child.text ?? ""));
      })
      .join("");
  const block = (child: RichTextNode): string => {
    switch (child.type) {
      case "heading":
        return `${"#".repeat(Math.min(Math.max(Number(child.attrs?.level) || 2, 2), 6))} ${inline(child.content)}`;
      case "paragraph":
        return inline(child.content);
      case "bullet_list":
        return (child.content ?? []).map((item) => `- ${(item.content ?? []).map(block).join(" ")}`).join("\n");
      case "ordered_list":
        return (child.content ?? []).map((item, i) => `${i + 1}. ${(item.content ?? []).map(block).join(" ")}`).join("\n");
      case "blockquote":
        return (child.content ?? []).map((c) => `> ${block(c)}`).join("\n");
      case "horizontal_rule":
        return "---";
      default:
        return inline(child.content);
    }
  };
  return blocks((node.content ?? []).map(block));
}

function productLines(products: MarkdownProduct[] | undefined): string | null {
  if (!products?.length) return null;
  return products
    .map((p) => `- ${link(p.title, `/products/${p.handle}`)}: ${formatPrice(p.price)}${p.availableForSale ? "" : " (sold out)"}`)
    .join("\n");
}

// One case per section in the content model.
function sectionToMarkdown(block: StoryblokBlok, state: State): string {
  switch (block.component) {
    case "hero":
      return blocks([
        block.eyebrow ? `**${oneLine(block.eyebrow)}**` : null,
        heading(state, block.headline),
        oneLine(block.subline),
        productLines(state.products[block._uid]),
      ]);
    case "rich_text":
      return richTextToMarkdown(block.text as RichTextNode);
    case "product_grid":
      return blocks([block.headline ? heading(state, block.headline) : null, productLines(state.products[block._uid])]);
    case "cta_banner":
      return blocks([
        heading(state, block.headline),
        oneLine(block.text),
        ((block.buttons as StoryblokBlok[] | undefined) ?? [])
          .map((button) => `- ${link(String(button.label ?? ""), resolveLink(button.link as never))}`)
          .join("\n"),
      ]);
    // case "feature_list": …
    // case "image_gallery": … (alt text and captions, not image URLs only)
    default:
      return "";
  }
}

export function sectionsToMarkdown(body: unknown, state: State): string {
  return blocks(((body as StoryblokBlok[] | undefined) ?? []).map((block) => sectionToMarkdown(block, state)));
}

export function storyToMarkdown({
  products,
  shortcodes,
  story: rawStory,
}: {
  products: StoryProducts;
  shortcodes: ShortcodeValues | null;
  story: StoryblokStory;
}): string {
  // Shortcodes resolve here too, so agents never see `{free_shipping_threshold}`.
  const story = shortcodes ? replaceShortcodesDeep(rawStory, shortcodes) : rawStory;
  const content = story.content as StoryblokBlok & { seo_description?: string; seo_title?: string; title?: string };
  const title = content.seo_title || content.title || story.name;
  const state: State = { hasH1: false, products };
  // doc_page: title, intro, then its body bloks (faq_accordion, size_table, callout, shipping_rates, …).
  const sections = sectionsToMarkdown(content.body, state);
  const body = state.hasH1 ? sections : blocks([`# ${oneLine(title)}`, sections]);
  return `${blocks([
    markdownFrontmatter({
      canonicalUrl: new URL(storyPath(story.full_slug), shopConfig.site.url).toString(),
      description: content.seo_description || undefined,
      lastUpdated: story.published_at ? story.published_at.replace(" ", "T") : undefined,
      title,
    }),
    body,
  ])}\n`;
}

// Every block that shows Shopify products, so the route can load live prices before rendering.
export function collectProductRefs(
  value: unknown,
  refs: Array<{ collection?: string; handles: string[]; limit: number; uid: string }> = [],
) {
  if (Array.isArray(value)) {
    for (const item of value) collectProductRefs(item, refs);
    return refs;
  }
  if (!value || typeof value !== "object") return refs;
  const block = value as StoryblokBlok;
  if (block.component === "product_grid") {
    const handles = parseShopifyHandles(block.products as never);
    const [collection] = parseShopifyHandles(block.collection as never);
    refs.push({ collection, handles, limit: handles.length || Number(block.limit) || 8, uid: block._uid });
  } else if (block.component === "hero" && block.product) {
    refs.push({ handles: parseShopifyHandles(block.product as never).slice(0, 1), limit: 1, uid: block._uid });
  }
  for (const [key, child] of Object.entries(block)) {
    if (!["collection", "product", "products"].includes(key)) collectProductRefs(child, refs);
  }
  return refs;
}
