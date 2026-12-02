#!/usr/bin/env node
// Read-modify-write migration: Shopify handle strings in picker fields -> the plugin's { plugin, items } shape.
import { flagValue, requireEnv, run, writeCache } from "./_lib/env.mjs";
import { listComponents, listStories } from "./_lib/components.mjs";
import { parseHandles, PICKER_PLUGINS, pickerValue, reportUnresolved } from "./_lib/pickers.mjs";
import { mapi, saveStoryContent } from "./_lib/storyblok.mjs";

const USAGE = `
Convert Shopify handle strings stored in picker fields into the Shopify field plugin's value shape
({ plugin, items: [{ id, handle, name, type, … }] }). Run after switching a model from text pickers to the plugin.

Usage:
  node storyblok-migrate-pickers.mjs [--dry-run] [--starts-with <folder/>]

Flags:
  --dry-run           Print the fields that would change; write nothing.
  --starts-with <p>   Only stories whose full_slug starts with this prefix.
  --root <dir>        Project root holding .env.local.

Behavior: reads every story, keeps every _uid, and saves only stories that changed. A story is
re-published only if it was cleanly published before; otherwise it is saved as a draft so pending
editor work is never published. A JSON backup of every touched story goes to .cache/storyblok-backups/.

Env: STORYBLOK_PERSONAL_ACCESS_TOKEN, STORYBLOK_SPACE_ID, STORYBLOK_REGION,
     NEXT_PUBLIC_SHOPIFY_STORE_DOMAIN, NEXT_PUBLIC_SHOPIFY_STOREFRONT_ACCESS_TOKEN.
`;

await run(USAGE, async (args) => {
  const dryRun = args.includes("--dry-run");
  const startsWith = flagValue(args, "--starts-with");
  requireEnv("STORYBLOK_PERSONAL_ACCESS_TOKEN", "STORYBLOK_SPACE_ID");

  // component name -> { field -> { plugin, kind } } from the live schema.
  const pickers = {};
  for (const component of await listComponents()) {
    for (const [key, field] of Object.entries(component.schema ?? {})) {
      if (field.type !== "custom" || !PICKER_PLUGINS.includes(field.field_type)) continue;
      const selectOnly = field.options?.find((o) => o.name === "selectOnly")?.value;
      const kind = selectOnly === "collection" || selectOnly === "category" ? "collection" : "product";
      (pickers[component.name] ??= {})[key] = { kind, plugin: field.field_type };
    }
  }
  if (!Object.keys(pickers).length) {
    console.log("No Shopify picker plugin fields in the space; nothing to migrate.");
    return;
  }
  requireEnv("NEXT_PUBLIC_SHOPIFY_STORE_DOMAIN", "NEXT_PUBLIC_SHOPIFY_STOREFRONT_ACCESS_TOKEN");

  const refs = await listStories(startsWith ? `starts_with=${encodeURIComponent(startsWith)}` : "");
  for (const ref of refs) {
    if (ref.is_folder) continue;
    const { story } = await mapi("GET", `/stories/${ref.id}`);
    const changes = [];
    const content = await migrate(story.content, pickers, changes);
    if (!changes.length) continue;
    console.log(`${dryRun ? "[dry] " : ""}${story.full_slug}: ${changes.join(", ")}`);
    if (dryRun) continue;
    writeCache(`storyblok-backups/${story.id}-${Date.now()}.json`, story);
    console.log(`  ${await saveStoryContent(story, content)}`);
  }
  reportUnresolved();
});

async function migrate(value, pickers, changes) {
  if (Array.isArray(value)) return Promise.all(value.map((item) => migrate(item, pickers, changes)));
  if (!value || typeof value !== "object") return value;
  const fields = typeof value.component === "string" ? pickers[value.component] : undefined;
  const out = {};
  for (const [key, child] of Object.entries(value)) {
    const picker = fields?.[key];
    if (picker && typeof child === "string" && child.trim()) {
      out[key] = await pickerValue(picker.plugin, picker.kind, parseHandles(child));
      changes.push(`${value.component}.${key}`);
    } else {
      out[key] = await migrate(child, pickers, changes);
    }
  }
  return out;
}
