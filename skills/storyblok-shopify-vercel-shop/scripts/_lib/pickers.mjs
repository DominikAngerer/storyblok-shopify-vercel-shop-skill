// Shopify picker fields for Storyblok: field definitions per plugin, and picker values built from handles.
import { loadEnv, requireEnv } from "./env.mjs";
import { listComponents } from "./components.mjs";
import { mapi } from "./storyblok.mjs";

const env = loadEnv();

// Storyblok's Shopify field plugins, newest first. "sb-shopify-v2" is the current app.
export const PICKER_PLUGINS = ["sb-shopify-v2", "sb-shopify"];

// MAPI rejects a field-type plugin that is not installed with 422 "not available in this space".
async function probe(fieldType) {
  const name = `zz_probe_${fieldType.replaceAll("-", "_")}`;
  try {
    const res = await mapi("POST", "/components", {
      component: { name, schema: { p: { field_type: fieldType, options: [], type: "custom" } } },
    });
    await mapi("DELETE", `/components/${res.component.id}`);
    return true;
  } catch (error) {
    if (/not available in this space/.test(error.message)) return false;
    throw error;
  }
}

// Uses the plugin the space already uses; otherwise probes (real runs only); otherwise text fields.
export async function detectPickerPlugin({ dryRun, textPickers }) {
  if (textPickers) return null;
  const used = new Set(
    (await listComponents()).flatMap((c) =>
      Object.values(c.schema ?? {})
        .filter((f) => f.type === "custom")
        .map((f) => f.field_type),
    ),
  );
  const inUse = PICKER_PLUGINS.find((plugin) => used.has(plugin));
  if (inUse) return inUse;
  if (dryRun) {
    console.log("[dry] no Shopify picker plugin in use yet; a real run probes the space for one");
    return null;
  }
  for (const plugin of PICKER_PLUGINS) if (await probe(plugin)) return plugin;
  return null;
}

// The Storyblok Shopify app links a space by the store's permanent myshopify domain (e.g. "abc123-x1.myshopify.com"),
// which differs from a renamed alias like "<brand>.myshopify.com"; a picker naming the alias fails in the editor with
// "Plugin could not be initialized" (the app's token request returns 401). Read it from the Admin API when available.
export async function pluginStoreDomain() {
  const fallback = env.NEXT_PUBLIC_SHOPIFY_STORE_DOMAIN ?? "<your-store>.myshopify.com";
  try {
    const { gql } = await import("./shopify.mjs");
    const { shop } = await gql(`{ shop { myshopifyDomain } }`);
    return shop.myshopifyDomain ?? fallback;
  } catch (error) {
    console.warn(`! Could not read the permanent myshopify domain (${error.message}); using ${fallback}`);
    return fallback;
  }
}

// Returns a field builder: shopify(name, { kind: "product" | "collection", limit, description }).
export function shopifyFieldBuilder(plugin, fields, storeDomain) {
  const shopDomain =
    storeDomain ?? env.NEXT_PUBLIC_SHOPIFY_STORE_DOMAIN ?? "<your-store>.myshopify.com";
  return (name, { kind = "product", limit = 1, ...extra } = {}) => {
    const isCollection = kind === "collection";
    if (!plugin) {
      const what = `Shopify ${isCollection ? "collection" : "product"} handle${limit > 1 ? "s, comma-separated" : ""}`;
      return fields.text(name, {
        ...extra,
        description: `${extra.description ? `${extra.description} ` : ""}${what}.`,
      });
    }
    const options =
      plugin === "sb-shopify-v2"
        ? [
            { name: "storeDomain", value: shopDomain },
            { name: "limit", value: String(limit) },
            { name: "selectOnly", value: isCollection ? "collection" : "product" },
          ]
        : // Legacy plugin: needs the Storefront endpoint and a public token, and calls collections "category".
          [
            { name: "endpoint", value: `https://${shopDomain}` },
            { name: "token", value: env.NEXT_PUBLIC_SHOPIFY_STOREFRONT_ACCESS_TOKEN ?? "" },
            { name: "limit", value: String(limit) },
            { name: "selectOnly", value: isCollection ? "category" : "product" },
          ];
    return fields.field("custom", name, { field_type: plugin, ...extra, options });
  };
}

async function storefront(query, variables) {
  requireEnv("NEXT_PUBLIC_SHOPIFY_STORE_DOMAIN", "NEXT_PUBLIC_SHOPIFY_STOREFRONT_ACCESS_TOKEN");
  const version = env.SHOPIFY_API_VERSION ?? "2026-10";
  const res = await fetch(
    `https://${env.NEXT_PUBLIC_SHOPIFY_STORE_DOMAIN}/api/${version}/graphql.json`,
    {
      body: JSON.stringify({ query, variables }),
      headers: {
        "Content-Type": "application/json",
        "X-Shopify-Storefront-Access-Token": env.NEXT_PUBLIC_SHOPIFY_STOREFRONT_ACCESS_TOKEN,
      },
      method: "POST",
    },
  );
  const json = await res.json();
  if (json.errors) throw new Error(JSON.stringify(json.errors));
  return json.data;
}

const cache = new Map();
export const unresolved = new Set();

// Item shapes match what Storyblok's Shopify field plugin stores. Resolved through the Storefront API,
// so only products/collections published to the token's sales channel (Headless) resolve.
export async function pickerItem(kind, handle) {
  const key = `${kind}:${handle}`;
  if (cache.has(key)) return cache.get(key);
  let item = null;
  if (kind === "product") {
    const { product } = await storefront(
      `query($h: String!) { product(handle: $h) { id title handle description featuredImage { url } variants(first: 250) { nodes { id title sku } } } }`,
      { h: handle },
    );
    if (product) {
      const variants = product.variants.nodes;
      item = {
        description: product.description,
        handle: product.handle,
        id: product.id,
        image: product.featuredImage?.url,
        name: product.title,
        sku: variants.length === 1 ? variants[0].sku : false,
        type: "product",
        variants: variants.length > 1 ? variants.map(({ id, sku, title }) => ({ id, sku, title })) : false,
      };
    }
  } else {
    const { collection } = await storefront(
      `query($h: String!) { collection(handle: $h) { id title handle description image { url } products(first: 250) { nodes { id } } } }`,
      { h: handle },
    );
    if (collection) {
      item = {
        childCount: collection.products.nodes.length,
        description: collection.description,
        handle: collection.handle,
        id: collection.id,
        image: collection.image?.url,
        name: collection.title,
        type: "category",
      };
    }
  }
  if (!item) unresolved.add(key);
  cache.set(key, item);
  return item;
}

// Value for a picker field: `{ plugin, items }` with a plugin, comma-separated handles without one.
export async function pickerValue(plugin, kind, handles) {
  if (!plugin) return handles.join(",");
  const items = await Promise.all(handles.map((handle) => pickerItem(kind, handle)));
  return { items: items.filter(Boolean), plugin };
}

export function parseHandles(value) {
  if (!value) return [];
  if (typeof value === "string") {
    return value
      .split(",")
      .map((handle) => handle.trim())
      .filter(Boolean);
  }
  return (value.items ?? []).flatMap((item) => (item.handle ? [item.handle] : []));
}

export function reportUnresolved() {
  if (unresolved.size) {
    console.log(`Shopify handles not found on the Storefront API (left out): ${[...unresolved].join(", ")}`);
  }
}

