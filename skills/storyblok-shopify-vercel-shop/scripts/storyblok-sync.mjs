#!/usr/bin/env node
// Syncs a Storyblok content model (components + groups) from a JS model file, with a diff.
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { randomUUID } from "node:crypto";

import { flagValue, missingEnv, ROOT, run } from "./_lib/env.mjs";
import { createRegistry, listComponents, printModel, syncComponents } from "./_lib/components.mjs";
import {
  detectPickerPlugin,
  pickerValue,
  pluginStoreDomain,
  reportUnresolved,
  shopifyFieldBuilder,
} from "./_lib/pickers.mjs";
import { findStory, mapi, overwriteStory, warnOverwrite } from "./_lib/storyblok.mjs";

const USAGE = `
Sync the Storyblok content model (components and component groups) from a model file.

Usage:
  node storyblok-sync.mjs [--model <file>] [--dry-run] [flags]

Flags:
  --model <file>             Model module (default: the skill's scripts/content-model.mjs).
                             Copy it into your project and pass that path, so the schema is versioned with the app.
  --dry-run                  Read only. Prints a per-component diff (+added ~changed -removed fields).
                             Without Storyblok credentials it prints the local model offline.
  --text-pickers             Use plain text handle fields instead of the Shopify field plugin.
  --seed-missing             Create seed stories (from the model's seedStories) that do not exist yet. Never touches existing stories.
  --overwrite-stories        DANGEROUS. Replace seed stories wholesale and publish them (new _uids, editor changes lost).
                             Prints the affected slugs and waits 5 seconds.
  --delete-demo-components   Delete Storyblok's starter components (feature, grid, teaser).
  --root <dir>               Project root holding .env.local (default: nearest package.json from cwd).
  -h, --help                 Show this help.

Env (.env.local): STORYBLOK_PERSONAL_ACCESS_TOKEN, STORYBLOK_SPACE_ID, STORYBLOK_REGION (default eu),
  NEXT_PUBLIC_SHOPIFY_STORE_DOMAIN (picker fields), NEXT_PUBLIC_SHOPIFY_STOREFRONT_ACCESS_TOKEN (seed picker values).

Component sync is authoritative: fields that exist only in the Storyblok UI are removed. Check "-field" lines first.
`;

const DEMO_COMPONENTS = ["feature", "grid", "teaser"];

await run(USAGE, async (argv) => {
  const args = new Set(argv);
  const dryRun = args.has("--dry-run");
  const modelPath = path.resolve(
    flagValue(argv, "--model") ?? fileURLToPath(new URL("./content-model.mjs", import.meta.url)),
  );
  const model = await import(pathToFileURL(modelPath).href);
  if (typeof model.default !== "function") {
    throw new Error(`${modelPath} must export a default function ({ define, fields, shopify }) => void`);
  }
  const relative = path.relative(ROOT, modelPath);
  console.log(`Model: ${relative.startsWith("..") ? modelPath : relative}`);

  const offline = missingEnv("STORYBLOK_PERSONAL_ACCESS_TOKEN", "STORYBLOK_SPACE_ID");
  if (offline.length && dryRun) {
    console.log(`No Storyblok credentials (${offline.join(", ")}); printing the local model offline.`);
    const { components, define, fields } = createRegistry();
    model.default({ define, fields, shopify: shopifyFieldBuilder(null, fields) });
    printModel(components);
    return;
  }

  const plugin = await detectPickerPlugin({ dryRun, textPickers: args.has("--text-pickers") });
  console.log(plugin ? `Shopify picker: ${plugin}` : "Shopify picker: text handle fields");

  const { components, define, fields } = createRegistry();
  const storeDomain = plugin === "sb-shopify-v2" ? await pluginStoreDomain() : undefined;
  model.default({ define, fields, shopify: shopifyFieldBuilder(plugin, fields, storeDomain) });
  await syncComponents(components, { dryRun });

  if (args.has("--seed-missing") || args.has("--overwrite-stories")) {
    if (typeof model.seedStories !== "function") throw new Error("The model exports no seedStories()");
    await seed(model, plugin, { dryRun, overwrite: args.has("--overwrite-stories") });
  }
  if (args.has("--delete-demo-components")) await deleteDemoComponents(dryRun);
  reportUnresolved();
  console.log("done");
});

async function seed(model, plugin, { dryRun, overwrite }) {
  const helpers = {
    blok: (component, values = {}) => ({ _uid: randomUUID(), component, ...values }),
    doc: (...paragraphs) => ({
      content: paragraphs.map((t) => ({ content: [{ text: t, type: "text" }], type: "paragraph" })),
      type: "doc",
    }),
    link: (url) => ({ cached_url: url, fieldtype: "multilink", id: "", linktype: "url", url }),
    pick: (kind, handles) => pickerValue(plugin, kind, handles),
  };
  const stories = await model.seedStories(helpers);
  const plan = [];
  for (const story of stories) {
    const exists = Boolean(await findStory(story.full_slug));
    if (exists && !overwrite) {
      console.log(`keep ${story.full_slug} (exists)`);
      continue;
    }
    plan.push({ ...story, exists });
  }
  if (dryRun) {
    for (const story of plan) console.log(`[dry] would ${story.exists ? "OVERWRITE" : "create"} ${story.full_slug}`);
    return;
  }
  const overwrites = plan.filter((story) => story.exists).map((story) => story.full_slug);
  if (overwrites.length) await warnOverwrite(overwrites);
  const ids = {};
  for (const story of plan) {
    const parentId = story.parent ? (ids[story.parent] ?? (await findStory(story.parent))?.id) : 0;
    const saved = await overwriteStory({ ...story, parent_id: parentId ?? 0 });
    ids[story.full_slug] = saved?.id;
  }
}

async function deleteDemoComponents(dryRun) {
  const existing = await listComponents();
  for (const name of DEMO_COMPONENTS) {
    const component = existing.find((c) => c.name === name);
    if (!component) continue;
    if (dryRun) {
      console.log(`[dry] would delete demo component ${name}`);
      continue;
    }
    await mapi("DELETE", `/components/${component.id}`);
    console.log(`deleted demo component ${name}`);
  }
}
