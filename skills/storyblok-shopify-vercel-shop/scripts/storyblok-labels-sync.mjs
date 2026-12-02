#!/usr/bin/env node
// Creates the Storyblok `labels` datasource and upserts UI microcopy from the code defaults,
// without overwriting values editors changed in Storyblok.
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

import { flagValue, missingEnv, readCache, ROOT, run, UsageError, writeCache } from "./_lib/env.mjs";
import { mapi, mapiAll, spaceId } from "./_lib/storyblok.mjs";

const USAGE = `
Sync UI microcopy ("labels") from code defaults into a Storyblok datasource.

Usage:
  node storyblok-labels-sync.mjs [--defaults <file>] [--dry-run] [flags]
  node storyblok-labels-sync.mjs --dimension de [--dimension-name German] [--translations <file>] [--dry-run]

Flags:
  --defaults <file>      Defaults: a JSON object { "cart.title": "Your bag", ... } (nested objects are
                         flattened with dots), or a JS/TS module exporting LABEL_DEFAULTS (or a default export).
                         Default: <root>/lib/labels/index.ts. TypeScript needs Node with type stripping (22.18+ / 23.6+).
  --datasource <slug>    Datasource slug (default: labels). --name sets its display name on create (default: Labels).
  --dry-run              Read only. Prints the diff: + create, ~ update, = kept (edited in Storyblok), ? only in Storyblok.
                         Without Storyblok credentials it prints the defaults offline.
  --force                Also overwrite values editors changed in Storyblok with the code default.
  --dimension <code>     Create the dimension (e.g. de) on the datasource if missing.
  --dimension-name <n>   Display name for a new dimension (default: the code).
  --translations <file>  With --dimension: JSON { key: value } written as dimension values, only where the
                         dimension value is empty (or differs from the last sync) unless --force.
  --root <dir>           Project root holding .env.local (default: nearest package.json from cwd).
  -h, --help             Show this help.

Editor safety: by default only missing keys are created. An existing value is updated only when it still
equals what this script wrote last time (baseline in .cache/storyblok-labels-<space>-<slug>.json), i.e. the
code default changed and no editor touched it. Keys that exist only in Storyblok are reported, never deleted.

Env (.env.local): STORYBLOK_PERSONAL_ACCESS_TOKEN, STORYBLOK_SPACE_ID, STORYBLOK_REGION (default eu).
`;

function flatten(object, prefix = "", out = {}) {
  for (const [key, value] of Object.entries(object)) {
    const name = prefix ? `${prefix}.${key}` : key;
    if (value && typeof value === "object" && !Array.isArray(value)) flatten(value, name, out);
    else if (typeof value === "string") out[name] = value;
    else throw new UsageError(`Label "${name}" must be a string, got ${JSON.stringify(value)}`);
  }
  return out;
}

async function loadLabelFile(file, { exportName }) {
  const resolved = path.resolve(file);
  if (!fs.existsSync(resolved)) throw new UsageError(`Not found: ${resolved}`);
  if (resolved.endsWith(".json")) return flatten(JSON.parse(fs.readFileSync(resolved, "utf8")));
  let mod;
  try {
    mod = await import(pathToFileURL(resolved).href);
  } catch (error) {
    const hint = /\.(c|m)?ts$/.test(resolved)
      ? "\nImporting TypeScript needs Node 22.18+/23.6+ (built-in type stripping) and a module without runtime imports. Or pass a .json file."
      : "";
    throw new UsageError(`Could not import ${resolved}: ${error instanceof Error ? error.message : error}${hint}`);
  }
  const data = (exportName && mod[exportName]) ?? mod.default;
  if (!data || typeof data !== "object") throw new UsageError(`${resolved} exports no ${exportName ?? "default"} object`);
  return flatten(data);
}

const show = (value) => JSON.stringify(value.length > 60 ? `${value.slice(0, 57)}...` : value);

await run(USAGE, async (argv) => {
  const dryRun = argv.includes("--dry-run");
  const force = argv.includes("--force");
  const slug = flagValue(argv, "--datasource") ?? "labels";
  const name = flagValue(argv, "--name") ?? "Labels";
  const dimension = flagValue(argv, "--dimension");
  const translationsFile = flagValue(argv, "--translations");
  if (translationsFile && !dimension) throw new UsageError("--translations needs --dimension <code>.");
  if (!/^[a-z0-9_-]+$/i.test(slug)) throw new UsageError(`Invalid datasource slug: ${slug}`);

  const defaultsFile = flagValue(argv, "--defaults") ?? path.join(ROOT, "lib/labels/index.ts");
  const defaults = await loadLabelFile(defaultsFile, { exportName: "LABEL_DEFAULTS" });
  const keys = Object.keys(defaults).sort();
  console.log(`Defaults: ${path.relative(ROOT, path.resolve(defaultsFile))} (${keys.length} keys) → datasource "${slug}"`);
  const translations = translationsFile ? await loadLabelFile(translationsFile, {}) : null;

  const offline = missingEnv("STORYBLOK_PERSONAL_ACCESS_TOKEN", "STORYBLOK_SPACE_ID");
  if (offline.length) {
    if (!dryRun) throw new UsageError(`Missing env: ${offline.join(", ")}. Set them in .env.local or use --dry-run.`);
    console.log(`No Storyblok credentials (${offline.join(", ")}); printing the defaults offline.`);
    for (const key of keys) console.log(`  ${key} = ${show(defaults[key])}`);
    return;
  }

  const cacheName = `storyblok-labels-${spaceId()}-${slug}.json`;
  const baseline = readCache(cacheName) ?? { dimensions: {}, values: {} };
  baseline.dimensions ??= {};

  // 1. Datasource
  const datasources = await mapiAll("/datasources", "datasources");
  let datasource = datasources.find((item) => item.slug === slug);
  if (!datasource) {
    console.log(`${dryRun ? "[dry] would create" : "creating"} datasource "${slug}" (${name})`);
    if (!dryRun) datasource = (await mapi("POST", "/datasources", { datasource: { name, slug } })).datasource;
  }

  // 2. Default values
  const existing = datasource ? await mapiAll(`/datasource_entries?datasource_id=${datasource.id}`, "datasource_entries") : [];
  const byName = new Map(existing.map((entry) => [entry.name, entry]));
  const counts = { created: 0, kept: 0, unchanged: 0, updated: 0 };
  const nextBaseline = { ...baseline.values };

  for (const key of keys) {
    const value = defaults[key];
    const entry = byName.get(key);
    if (!entry) {
      console.log(`  + ${key} ${show(value)}`);
      counts.created++;
      nextBaseline[key] = value;
      if (!dryRun) {
        await mapi("POST", "/datasource_entries", { datasource_entry: { datasource_id: datasource.id, name: key, value } });
      }
      continue;
    }
    if (entry.value === value) {
      counts.unchanged++;
      nextBaseline[key] = value;
      continue;
    }
    const untouched = baseline.values[key] !== undefined && baseline.values[key] === entry.value;
    if (!untouched && !force) {
      console.log(`  = ${key} kept ${show(entry.value)} (edited in Storyblok; code default ${show(value)}; --force overwrites)`);
      counts.kept++;
      continue;
    }
    console.log(`  ~ ${key} ${show(entry.value)} → ${show(value)}`);
    counts.updated++;
    nextBaseline[key] = value;
    if (!dryRun) await mapi("PUT", `/datasource_entries/${entry.id}`, { datasource_entry: { name: key, value } });
  }
  for (const entry of existing) {
    if (!(entry.name in defaults)) console.log(`  ? ${entry.name} exists only in Storyblok (no code default; not deleted)`);
  }
  console.log(
    `Default values: ${counts.created} to create, ${counts.updated} to update, ${counts.kept} kept, ${counts.unchanged} unchanged.`,
  );

  // 3. Optional dimension (language or market) and its values
  if (dimension) await syncDimension({ baseline, datasource, dimension, dryRun, force, keys, translations, argv });

  if (!dryRun) {
    const file = writeCache(cacheName, { dimensions: baseline.dimensions, values: nextBaseline });
    console.log(`Baseline: ${path.relative(ROOT, file)}`);
  }
  console.log(dryRun ? "dry run, nothing written" : "done");
});

async function syncDimension({ argv, baseline, datasource, dimension, dryRun, force, keys, translations }) {
  let dim = datasource?.dimensions?.find((item) => item.entry_value === dimension);
  if (!dim) {
    const dimName = flagValue(argv, "--dimension-name") ?? dimension;
    console.log(`${dryRun ? "[dry] would create" : "creating"} dimension "${dimension}" (${dimName})`);
    if (!dryRun) {
      const res = await mapi("PUT", `/datasources/${datasource.id}`, {
        datasource: { dimensions_attributes: [{ entry_value: dimension, name: dimName }], name: datasource.name, slug: datasource.slug },
      });
      dim = res.datasource?.dimensions?.find((item) => item.entry_value === dimension);
      if (!dim) {
        const fresh = await mapi("GET", `/datasources/${datasource.id}`);
        dim = fresh.datasource?.dimensions?.find((item) => item.entry_value === dimension);
      }
      if (!dim) throw new Error(`Dimension "${dimension}" was not created; check the datasource settings in Storyblok.`);
    }
  }
  if (!translations) return;

  const entries = dim
    ? await mapiAll(`/datasource_entries?datasource_id=${datasource.id}&dimension=${dim.id}`, "datasource_entries")
    : [];
  const byName = new Map(entries.map((entry) => [entry.name, entry]));
  const last = (baseline.dimensions[dimension] ??= {});
  let written = 0;
  for (const key of Object.keys(translations).sort()) {
    const value = translations[key];
    if (!keys.includes(key)) {
      console.log(`  [${dimension}] ! ${key} has no code default; add it to the defaults first (skipped)`);
      continue;
    }
    const entry = byName.get(key);
    if (!entry && !dryRun) {
      console.log(`  [${dimension}] ! ${key} not in Storyblok yet (run without --dimension first); skipped`);
      continue;
    }
    const current = entry?.dimension_value ?? "";
    if (current === value) {
      last[key] = value;
      continue;
    }
    const untouched = !current || (last[key] !== undefined && last[key] === current);
    if (!untouched && !force) {
      console.log(`  [${dimension}] = ${key} kept ${show(current)} (edited in Storyblok; --force overwrites)`);
      continue;
    }
    console.log(`  [${dimension}] ~ ${key} ${current ? `${show(current)} → ` : ""}${show(value)}`);
    written++;
    last[key] = value;
    if (!dryRun) {
      // The default `value` is sent unchanged; dimension_id selects which dimension_value is written.
      await mapi("PUT", `/datasource_entries/${entry.id}`, {
        datasource_entry: { dimension_value: value, name: entry.name, value: entry.value },
        dimension_id: dim.id,
      });
    }
  }
  console.log(`Dimension "${dimension}": ${written} value(s) ${dryRun ? "to write" : "written"}.`);
}
