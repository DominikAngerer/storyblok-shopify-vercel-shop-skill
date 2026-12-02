// TEMPLATE (storyblok-shopify-vercel-shop skill): shortcodes that insert live Shopify values into
// Storyblok copy, e.g. "Free shipping over {free_shipping_threshold}". Universal (no server imports).
// See references/shortcodes.md for where the values come from and which fields support them.

export const SHORTCODES = [
  "express_shipping",
  "free_shipping_threshold",
  "shipping_countries",
  "standard_shipping",
] as const;

export type Shortcode = (typeof SHORTCODES)[number];
export type ShortcodeValues = Partial<Record<Shortcode, string>>;

// Blocks that need the same Shopify data even without a shortcode in their copy.
export const SHORTCODE_BLOCKS = ["shipping_rates"];

const PATTERN = new RegExp(`\\{(${SHORTCODES.join("|")})\\}`, "g");

// Storyblok metadata keys are never rewritten.
const SKIPPED_KEYS = new Set(["_editable", "_uid", "component"]);

// Unknown tokens and tokens without a Shopify value stay as typed, so a broken one is visible on the page.
export function replaceShortcodes(text: string, values: ShortcodeValues): string {
  return text.replace(PATTERN, (match, name: Shortcode) => values[name] ?? match);
}

export function replaceShortcodesDeep<T>(value: T, values: ShortcodeValues): T {
  if (typeof value === "string") return replaceShortcodes(value, values) as T;
  if (Array.isArray(value)) return value.map((item) => replaceShortcodesDeep(item, values)) as T;
  if (!value || typeof value !== "object") return value;
  return Object.fromEntries(
    Object.entries(value).map(([key, child]) => [key, SKIPPED_KEYS.has(key) ? child : replaceShortcodesDeep(child, values)]),
  ) as T;
}

// True when content uses a shortcode or a block that needs Shopify data, so only those pages call Shopify.
export function needsShortcodeValues(value: unknown): boolean {
  if (value === null || value === undefined) return false;
  const json = typeof value === "string" ? value : JSON.stringify(value);
  PATTERN.lastIndex = 0;
  return PATTERN.test(json) || SHORTCODE_BLOCKS.some((name) => json.includes(`"component":"${name}"`));
}
