// TEMPLATE (storyblok-shopify-vercel-shop skill): production preview entry point.
// Set a Storyblok preview URL (Settings → Visual Editor) to https://<host>/api/storyblok/draft?slug=
// The editor's signed token is verified before draft mode is enabled.
import { draftMode } from "next/headers";
import { redirect } from "next/navigation";

import { storyPath } from "@/lib/storyblok";
import { isValidEditorRequest } from "@/lib/storyblok/request";

export async function GET(request: Request) {
  if (!isValidEditorRequest(request)) {
    return Response.json({ error: "Invalid Storyblok editor token" }, { status: 401 });
  }

  const url = new URL(request.url);
  const slug = url.searchParams.get("slug") ?? "";
  url.searchParams.delete("slug");

  (await draftMode()).enable();

  // Keep the _storyblok query params: the bridge reads them on the target page.
  const search = url.searchParams.toString();
  // products/<handle> and collections/<handle> stories preview on their Shopify routes, so storyPath maps them as-is.
  redirect(`${storyPath(slug || "home")}${search ? `?${search}` : ""}`);
}
