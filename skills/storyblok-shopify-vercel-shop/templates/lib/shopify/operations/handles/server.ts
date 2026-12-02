// TEMPLATE (storyblok-shopify-vercel-shop skill): product and collection handles on the Storefront API,
// handles only, paginated by cursor. Separate from the product/collection operations so Proxy stays small.
import { gql } from "@shopify/hydrogen";

import { shopConfig } from "@/lib/config";
import type { CommerceLocale } from "@/lib/config/types";
import { assertStorefrontOk } from "@/lib/shopify/errors/server";
import { storefront } from "@/lib/shopify/storefront/server";
import type { ResultOf, StorefrontResponse } from "@/lib/shopify/types";

const PAGE_SIZE = 250;

const GET_PRODUCT_HANDLES_QUERY = gql(`#graphql
  query getProductHandles($first: Int!, $after: String, $country: CountryCode, $language: LanguageCode) @inContext(country: $country, language: $language) {
    products(first: $first, after: $after) {
      nodes {
        handle
      }
      pageInfo {
        endCursor
        hasNextPage
      }
    }
  }
`);

const GET_COLLECTION_HANDLES_QUERY = gql(`#graphql
  query getCollectionHandles($first: Int!, $after: String, $country: CountryCode, $language: LanguageCode) @inContext(country: $country, language: $language) {
    collections(first: $first, after: $after) {
      nodes {
        handle
      }
      pageInfo {
        endCursor
        hasNextPage
      }
    }
  }
`);

interface HandlesParams {
  locale?: CommerceLocale;
  signal?: AbortSignal;
}

export async function fetchProductHandles({
  locale = shopConfig.localization,
  signal,
}: HandlesParams = {}): Promise<string[]> {
  const handles: string[] = [];
  for (let after: string | null = null; ;) {
    const response: StorefrontResponse<ResultOf<typeof GET_PRODUCT_HANDLES_QUERY>> =
      await storefront.request(GET_PRODUCT_HANDLES_QUERY, {
        locale,
        signal,
        variables: { after, first: PAGE_SIZE },
      });
    assertStorefrontOk(response, "getProductHandles");
    const { nodes, pageInfo } = response.data.products;
    handles.push(...nodes.map((node) => node.handle));
    if (!pageInfo.hasNextPage || !pageInfo.endCursor) return handles;
    after = pageInfo.endCursor;
  }
}

export async function fetchCollectionHandles({
  locale = shopConfig.localization,
  signal,
}: HandlesParams = {}): Promise<string[]> {
  const handles: string[] = [];
  for (let after: string | null = null; ;) {
    const response: StorefrontResponse<ResultOf<typeof GET_COLLECTION_HANDLES_QUERY>> =
      await storefront.request(GET_COLLECTION_HANDLES_QUERY, {
        locale,
        signal,
        variables: { after, first: PAGE_SIZE },
      });
    assertStorefrontOk(response, "getCollectionHandles");
    const { nodes, pageInfo } = response.data.collections;
    handles.push(...nodes.map((node) => node.handle));
    if (!pageInfo.hasNextPage || !pageInfo.endCursor) return handles;
    after = pageInfo.endCursor;
  }
}
