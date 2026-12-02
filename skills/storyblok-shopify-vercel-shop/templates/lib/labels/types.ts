// TEMPLATE (storyblok-shopify-vercel-shop skill): label types, derived from LABEL_DEFAULTS so a typo
// in a key is a type error and a new key only needs a default in ./index.ts.
import type { LABEL_DEFAULTS } from "./index";

export type LabelKey = keyof typeof LABEL_DEFAULTS;
export type Labels = Record<LabelKey, string>;
export type LabelVars = Record<string, number | string>;

// "cart.items" for keys "cart.items.one" + "cart.items.other".
export type PluralLabelBase = LabelKey extends infer Key ? (Key extends `${infer Base}.other` ? Base : never) : never;

// Content Delivery API: GET /v2/cdn/datasource_entries?datasource=<slug>[&dimension=<code>]
export interface StoryblokDatasourceEntry {
  dimension_value?: string | null;
  id: number;
  name: string;
  value: string;
}

export interface StoryblokDatasourceEntriesResponse {
  cv?: number | null;
  datasource_entries: StoryblokDatasourceEntry[];
}
