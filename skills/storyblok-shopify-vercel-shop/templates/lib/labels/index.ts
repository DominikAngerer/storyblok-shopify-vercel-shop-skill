// TEMPLATE (storyblok-shopify-vercel-shop skill): UI microcopy ("labels") with code fallbacks.
// Universal: no server imports, safe in client components. Editors change the values in the Storyblok
// datasource `labels`; LABEL_DEFAULTS is the source of truth for which keys exist and what renders when
// a key is missing. See references/labels-datasource.md.
//
// Keys: `area.element[.state]`, lowercase, dots between parts, underscores inside a part.
// Plurals: one key per CLDR category, at least `.one` and `.other` (see `plural`).
// Placeholders: `{name}` for values passed in code; shortcodes such as `{free_shipping_threshold}` are
// resolved on the server and pass through `formatLabel` untouched.
//
// Keep this module free of runtime imports: scripts/storyblok-labels-sync.mjs imports it directly
// (Node with built-in TypeScript type stripping) to upsert the defaults into Storyblok.
import type { LabelKey, Labels, LabelVars, PluralLabelBase } from "./types";

export const LABELS_DATASOURCE = "labels";

export const LABEL_DEFAULTS = {
  "a11y.close_bag": "Close bag",
  "a11y.close_menu": "Close menu",
  "a11y.open_bag": "Open bag",
  "a11y.open_menu": "Open menu",
  "cart.checkout": "Checkout",
  "cart.empty": "Your bag is empty.",
  "cart.items.one": "{count} item",
  "cart.items.other": "{count} items",
  "cart.remove": "Remove",
  "cart.removed": "{title} removed",
  "cart.subtotal": "Subtotal",
  "cart.title": "Your bag",
  "cart.undo": "Undo",
  "error.404.headline": "Page not found",
  "error.404.text": "The page you're looking for doesn't exist.",
  "error.500.headline": "Something went wrong",
  "error.500.text": "Please try again in a moment.",
  "pdp.add_to_bag": "Add to bag",
  "pdp.size_guide": "Size guide",
  "pdp.sold_out": "Sold out",
  "search.no_results": "No results for “{query}”",
  "search.placeholder": "Search products",
} satisfies Record<string, string>;

export const LABEL_KEYS = Object.keys(LABEL_DEFAULTS) as LabelKey[];

export function isLabelKey(key: string): key is LabelKey {
  return Object.hasOwn(LABEL_DEFAULTS, key);
}

// Merges datasource values over the defaults. Empty values count as missing, so clearing an entry in
// Storyblok restores the default instead of rendering nothing. Unknown keys are reported, never rendered.
export function mergeLabels(values: Record<string, string>): { labels: Labels; missing: LabelKey[]; unknown: string[] } {
  const labels = { ...LABEL_DEFAULTS } as Labels;
  const missing: LabelKey[] = [];
  for (const key of LABEL_KEYS) {
    const value = values[key];
    if (typeof value === "string" && value.trim()) labels[key] = value;
    else missing.push(key);
  }
  const unknown = Object.keys(values).filter((key) => !isLabelKey(key));
  return { labels, missing, unknown };
}

const PLACEHOLDER = /\{([a-z0-9_]+)\}/gi;

// Replaces `{name}` with vars[name]. Placeholders without a value (shortcodes, typos) stay as typed,
// so a broken one is visible instead of silently disappearing.
export function formatLabel(template: string, vars?: LabelVars): string {
  if (!vars) return template;
  return template.replace(PLACEHOLDER, (match, name: string) =>
    Object.hasOwn(vars, name) ? String(vars[name]) : match,
  );
}

// Never throws and never renders an empty string: datasource value, then code default, then the key.
export function label(labels: Partial<Labels> | null | undefined, key: LabelKey, vars?: LabelVars): string {
  return formatLabel(labels?.[key] || LABEL_DEFAULTS[key] || key, vars);
}

// Plural keys are `<base>.<category>` (Intl.PluralRules: zero, one, two, few, many, other);
// `.other` is required, every other category falls back to it. `{count}` is filled with the formatted count.
export function plural(
  labels: Partial<Labels> | null | undefined,
  base: PluralLabelBase,
  count: number,
  { locale = "en", vars }: { locale?: string; vars?: LabelVars } = {},
): string {
  const category = new Intl.PluralRules(locale).select(count);
  const exact = `${base}.${category}`;
  const key = (isLabelKey(exact) ? exact : `${base}.other`) as LabelKey;
  return label(labels, key, { count: new Intl.NumberFormat(locale).format(count), ...vars });
}

// Pick the few strings a client component needs and pass them as props (plain strings, no fetching).
export function pickLabels<K extends LabelKey>(labels: Labels, keys: readonly K[]): Pick<Labels, K> {
  return Object.fromEntries(keys.map((key) => [key, labels[key]])) as Pick<Labels, K>;
}
