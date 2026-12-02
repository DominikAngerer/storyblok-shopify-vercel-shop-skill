#!/usr/bin/env node
// Checks (and optionally fixes) that the catalog is published to the Headless channel only.
import { run } from "./_lib/env.mjs";
import { findPublications, gql } from "./_lib/shopify.mjs";

const USAGE = `
Check that every product and collection is published to the Headless sales channel and NOT to the Online Store.

Usage:
  node shopify-headless-check.mjs                          # read-only report; exits 1 if anything is wrong
  node shopify-headless-check.mjs --unpublish-online-store [--dry-run]
  node shopify-headless-check.mjs --publish-headless [--dry-run]

Flags:
  --unpublish-online-store   Remove every product/collection from the Online Store channel.
  --publish-headless         Publish every product/collection that is missing from the Headless channel.
  --dry-run                  With the flags above: print what would change, write nothing.
  --root <dir>               Project root holding .env.local.

Env: NEXT_PUBLIC_SHOPIFY_STORE_DOMAIN, SHOPIFY_ADMIN_CLIENT_ID, SHOPIFY_ADMIN_CLIENT_SECRET
     (a Dev Dashboard app installed on the store, client-credentials grant; scopes roughly
     read_products, read_publications, write_publications; confirm against Shopify's docs).

Never publish to the Online Store and never password-protect it: the Online Store only hosts a
redirect theme, and its password page blocks the headless checkout.
`;

const STATUS_QUERY = `query($online: ID!, $headless: ID!, $after: ID) {
  products(first: 100, after: $after) { pageInfo { hasNextPage endCursor } nodes { id handle online: publishedOnPublication(publicationId: $online) headless: publishedOnPublication(publicationId: $headless) } }
}`;
const COLLECTION_QUERY = `query($online: ID!, $headless: ID!, $after: ID) {
  collections(first: 100, after: $after) { pageInfo { hasNextPage endCursor } nodes { id handle online: publishedOnPublication(publicationId: $online) headless: publishedOnPublication(publicationId: $headless) } }
}`;

async function list(query, key, vars) {
  const nodes = [];
  let after = null;
  do {
    const data = await gql(query, { ...vars, after });
    nodes.push(...data[key].nodes.map((n) => ({ ...n, kind: key.slice(0, -1) })));
    after = data[key].pageInfo.hasNextPage ? data[key].pageInfo.endCursor : null;
  } while (after);
  return nodes;
}

await run(USAGE, async (args) => {
  const dryRun = args.includes("--dry-run");
  const { headless, onlineStore } = await findPublications();
  // Without an Online Store publication, use the headless ID twice so the query stays valid.
  const vars = { headless: headless.id, online: onlineStore?.id ?? headless.id };
  const items = [
    ...(await list(STATUS_QUERY, "products", vars)),
    ...(await list(COLLECTION_QUERY, "collections", vars)),
  ].map((item) => ({ ...item, online: onlineStore ? item.online : false }));

  if (args.includes("--unpublish-online-store") && onlineStore) {
    for (const item of items.filter((i) => i.online)) {
      if (dryRun) {
        console.log(`[dry] would unpublish ${item.kind} ${item.handle} from the Online Store`);
        continue;
      }
      await gql(
        `mutation($id: ID!, $input: [PublicationInput!]!) { publishableUnpublish(id: $id, input: $input) { userErrors { field message } } }`,
        { id: item.id, input: [{ publicationId: onlineStore.id }] },
      );
      item.online = false;
      console.log(`unpublished ${item.kind} ${item.handle} from the Online Store`);
    }
  }
  if (args.includes("--publish-headless")) {
    for (const item of items.filter((i) => !i.headless)) {
      if (dryRun) {
        console.log(`[dry] would publish ${item.kind} ${item.handle} to ${headless.name}`);
        continue;
      }
      await gql(
        `mutation($id: ID!, $input: [PublicationInput!]!) { publishablePublish(id: $id, input: $input) { userErrors { field message } } }`,
        { id: item.id, input: [{ publicationId: headless.id }] },
      );
      item.headless = true;
      console.log(`published ${item.kind} ${item.handle} to ${headless.name}`);
    }
  }

  let problems = 0;
  for (const item of items) {
    const bad = item.online || !item.headless;
    if (bad) problems++;
    console.log(`${bad ? "!" : " "} ${item.kind} ${item.handle} online=${item.online} headless=${item.headless}`);
  }
  console.log(
    problems
      ? `${problems} item(s) on the Online Store or missing from ${headless.name}`
      : `OK: ${items.length} item(s), Headless only`,
  );
  if (problems && !dryRun) process.exitCode = 1;
});
