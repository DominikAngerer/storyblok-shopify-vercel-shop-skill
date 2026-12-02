// TEMPLATE (storyblok-shopify-vercel-shop skill): Markdown mirror for every routable story.
// vercel/shop already serves /md, /md/products/*, /md/collections/*, /md/search and rewrites
// `<path>.md` / `Accept: text/markdown` in proxy.ts via lib/markdown/representation. Route all other
// paths to /md/stories<path> in getMarkdownPath (see references/markdown-mirrors.md).
import { markdownHeaders } from "@/lib/markdown/representation";
import { storyToMarkdown } from "@/lib/markdown/storyblok";
import { loadStoryProducts } from "@/lib/markdown/storyblok/server";
import { getShortcodeValuesFor } from "@/lib/shortcodes/server";
import { isRoutableStorySlug } from "@/lib/storyblok";
import { getStory } from "@/lib/storyblok/server";

// Stored-output model: each story renders on demand and stays cached until its tag is invalidated.
export function generateStaticParams(): Array<{ slug: string[] }> {
  return [];
}

export async function GET(_request: Request, { params }: { params: Promise<{ slug: string[] }> }) {
  const { slug } = await params;
  const fullSlug = slug.map(decodeURIComponent).join("/");
  const pathname = `/${fullSlug}`;
  try {
    const story = isRoutableStorySlug(fullSlug) ? await getStory(fullSlug) : null;
    if (!story) {
      return new Response("# Not found\n\nThis page does not exist.\n", {
        headers: markdownHeaders({ cacheControl: "public, max-age=3600", pathname }),
        status: 404,
      });
    }
    const [products, shortcodes] = await Promise.all([
      loadStoryProducts(story.content),
      getShortcodeValuesFor(story.content),
    ]);
    return new Response(storyToMarkdown({ products, shortcodes, story }), {
      headers: markdownHeaders({
        cacheControl: "public, max-age=86400, stale-while-revalidate=604800",
        pathname,
      }),
    });
  } catch {
    return new Response("# Server Error\n\nPlease try again later.\n", {
      headers: markdownHeaders({ cacheControl: "no-store", pathname }),
      status: 500,
    });
  }
}
