// Shopify Admin GraphQL via a Dev Dashboard app's client-credentials grant, plus sales-channel helpers.
import { loadEnv, readCache, requireEnv, sleep, writeCache } from "./env.mjs";

const env = loadEnv();
export const ADMIN_API_VERSION = env.SHOPIFY_ADMIN_API_VERSION ?? "2026-10";
const TOKEN_CACHE = "shopify-admin-token.json";

export function shopDomain() {
  requireEnv("NEXT_PUBLIC_SHOPIFY_STORE_DOMAIN");
  return env.NEXT_PUBLIC_SHOPIFY_STORE_DOMAIN;
}

// Token is cached in <root>/.cache (mode 600, keep .cache git-ignored). Delete the file after changing scopes.
async function getAdminToken() {
  const shop = shopDomain();
  const cached = readCache(TOKEN_CACHE);
  if (cached?.shop === shop && cached.expires_at > Date.now()) return cached.access_token;
  requireEnv("SHOPIFY_ADMIN_CLIENT_ID", "SHOPIFY_ADMIN_CLIENT_SECRET");
  const res = await fetch(`https://${shop}/admin/oauth/access_token`, {
    body: new URLSearchParams({
      client_id: env.SHOPIFY_ADMIN_CLIENT_ID,
      client_secret: env.SHOPIFY_ADMIN_CLIENT_SECRET,
      grant_type: "client_credentials",
    }),
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    method: "POST",
  });
  if (!res.ok) throw new Error(`Admin token exchange failed: HTTP ${res.status}`);
  const json = await res.json();
  const lifetime = Number(json.expires_in) > 0 ? Number(json.expires_in) * 1000 : 24 * 3600 * 1000;
  writeCache(TOKEN_CACHE, {
    access_token: json.access_token,
    expires_at: Date.now() + lifetime - 3600 * 1000,
    shop,
  });
  return json.access_token;
}

let adminToken;
export async function gql(query, variables = {}, { allowUserErrors = false } = {}) {
  adminToken ??= await getAdminToken();
  const url = `https://${shopDomain()}/admin/api/${ADMIN_API_VERSION}/graphql.json`;
  for (let attempt = 0; attempt < 5; attempt++) {
    const res = await fetch(url, {
      body: JSON.stringify({ query, variables }),
      headers: { "Content-Type": "application/json", "X-Shopify-Access-Token": adminToken },
      method: "POST",
    });
    if (res.status === 429 || res.status >= 500) {
      await sleep(1000 * (attempt + 1));
      continue;
    }
    const json = await res.json();
    if (json.errors) {
      if (JSON.stringify(json.errors).includes("THROTTLED")) {
        await sleep(2000);
        continue;
      }
      throw new Error(`GraphQL errors: ${JSON.stringify(json.errors, null, 1)}`);
    }
    if (!allowUserErrors) {
      for (const [key, value] of Object.entries(json.data ?? {})) {
        if (Array.isArray(value?.userErrors) && value.userErrors.length) {
          throw new Error(`${key} userErrors: ${JSON.stringify(value.userErrors)}`);
        }
      }
    }
    return json.data;
  }
  throw new Error("Shopify Admin API: retries exhausted");
}

let publications;
export async function listPublications() {
  publications ??= (await gql(`{ publications(first: 50) { nodes { id name } } }`)).publications.nodes;
  return publications;
}

// Looked up by name at runtime; no publication IDs are hard-coded.
export async function findPublications() {
  const all = await listPublications();
  const onlineStore = all.find((p) => /online store/i.test(p.name ?? ""));
  const headless = all.find((p) => /headless/i.test(p.name ?? ""));
  if (!headless) {
    throw new Error(
      `No "Headless" sales channel found (channels: ${all.map((p) => p.name).join(", ") || "none"}).\n` +
        "Install Shopify's Headless channel and create a storefront first.",
    );
  }
  if (onlineStore && headless.id === onlineStore.id) throw new Error("Headless lookup resolved to the Online Store");
  return { headless, onlineStore };
}
