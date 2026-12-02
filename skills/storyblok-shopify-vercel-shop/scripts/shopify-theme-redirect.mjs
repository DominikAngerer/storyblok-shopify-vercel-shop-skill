#!/usr/bin/env node
// Writes a redirect block into the live Online Store theme so storefront visitors land on the headless site.
import { run } from "./_lib/env.mjs";
import { gql } from "./_lib/shopify.mjs";

const USAGE = `
Insert (or replace) a redirect block in the live theme's layout/theme.liquid that sends Online Store
visitors to the headless site, while cart, checkout, account, and policy paths stay on Shopify.

Usage:
  node shopify-theme-redirect.mjs https://<site> [--dry-run]

Flags:
  --dry-run     Read the theme and print what would change.
  --root <dir>  Project root holding .env.local.

Env: NEXT_PUBLIC_SHOPIFY_STORE_DOMAIN, SHOPIFY_ADMIN_CLIENT_ID, SHOPIFY_ADMIN_CLIENT_SECRET
     (Admin app scopes roughly read_themes, write_themes. If Shopify refuses the theme write,
     the script prints the block so you can paste it into theme.liquid by hand).

Re-running replaces its own block, so run it again whenever the production domain changes.
Do NOT enable Online Store password protection: it blocks the headless checkout.
`;

const START = "{%- comment -%} headless storefront redirect {%- endcomment -%}";
const END = "{%- comment -%} /headless storefront redirect {%- endcomment -%}";

function redirectBlock(target) {
  const origin = JSON.stringify(target.replace(/\/$/, ""));
  return `${START}
    {%- unless request.design_mode -%}
    <script>
      (function () {
        var keep = /^\\/(cart|checkout|checkouts|account|customer_authentication|policies|apps|services|tools|password)(\\/|$)/;
        if (!keep.test(location.pathname)) location.replace(${origin} + location.pathname + location.search);
      })();
    </script>
    <meta name="robots" content="noindex">
    {%- endunless -%}
    ${END}`;
}

const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

await run(USAGE, async (args) => {
  const target = args.find((arg) => !arg.startsWith("--") && arg.startsWith("https://"));
  const dryRun = args.includes("--dry-run");
  if (!target) {
    console.error(USAGE.trim());
    process.exitCode = 1;
    return;
  }
  const block = redirectBlock(target);
  const existingBlock = new RegExp(`${escape(START)}[\\s\\S]*?${escape(END)}`);

  const { themes } = await gql(`{ themes(first: 20, roles: [MAIN]) { nodes { id name } } }`);
  const theme = themes.nodes[0];
  if (!theme) throw new Error("No published (MAIN) theme found");
  const { theme: files } = await gql(
    `query($id: ID!) { theme(id: $id) { files(filenames: ["layout/theme.liquid"]) { nodes { body { ... on OnlineStoreThemeFileBodyText { content } } } } } }`,
    { id: theme.id },
  );
  const source = files.files.nodes[0]?.body?.content;
  if (!source) throw new Error("Could not read layout/theme.liquid");
  const hasBlock = existingBlock.test(source);
  if (!hasBlock && !source.includes("<head>")) throw new Error("layout/theme.liquid has no <head> tag");
  const next = hasBlock
    ? source.replace(existingBlock, () => block)
    : source.replace("<head>", () => `<head>\n    ${block}`);

  if (next === source) {
    console.log(`theme "${theme.name}": redirect block already points at ${target}`);
    return;
  }
  if (dryRun) {
    console.log(`[dry] theme "${theme.name}": would ${hasBlock ? "replace" : "insert"} the redirect block -> ${target}\n`);
    console.log(block);
    return;
  }
  const { themeFilesUpsert } = await gql(
    `mutation($id: ID!, $files: [OnlineStoreThemeFilesUpsertFileInput!]!) {
      themeFilesUpsert(themeId: $id, files: $files) { upsertedThemeFiles { filename } userErrors { field message } }
    }`,
    { files: [{ body: { type: "TEXT", value: next }, filename: "layout/theme.liquid" }], id: theme.id },
    { allowUserErrors: true },
  );
  if (themeFilesUpsert.userErrors?.length) {
    console.error(`Theme write refused: ${JSON.stringify(themeFilesUpsert.userErrors)}`);
    console.error("Paste this block right after <head> in layout/theme.liquid instead:\n");
    console.error(block);
    process.exitCode = 1;
    return;
  }
  console.log(`theme "${theme.name}": redirect block ${hasBlock ? "replaced" : "inserted"} -> ${target}`);
});
