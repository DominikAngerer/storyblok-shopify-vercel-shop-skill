// Default Storyblok content model for a Storyblok + headless Shopify storefront.
//
// This file is meant to be copied into the storefront project (for example to
// scripts/storyblok/content-model.mjs) and edited there, then synced with:
//   node <skill>/scripts/storyblok-sync.mjs --model scripts/storyblok/content-model.mjs --dry-run
//
// Every component here needs a React component in the registry AND a Markdown renderer
// (see references/content-model.md and references/markdown-mirrors.md). Remove what you won't build.
//
// Groups: "Content types" (root stories), "Sections" (anything a page body accepts),
// "Elements" (nested-only bloks), "Docs" (help/legal page bloks).

/**
 * @param {object} api
 * @param {Function} api.define   define(group, name, displayName, description, () => schema, options)
 * @param {object}   api.fields   field builders (text, textarea, richtext, bloks, sectionBloks, option, …)
 * @param {Function} api.shopify  shopify(name, { kind: "product" | "collection", limit, description })
 */
export default function contentModel({ define, fields, shopify }) {
  const {
    asset,
    bloks,
    boolean,
    datetime,
    multiasset,
    multilink,
    number,
    option,
    richtext,
    sectionBloks,
    tab,
    table,
    text,
    textarea,
  } = fields;

  const seo = {
    "tab-seo": tab("SEO", ["seo_title", "seo_description"]),
    seo_title: text("SEO title", { max_length: 70 }),
    seo_description: textarea("SEO description", { max_length: 160 }),
  };

  // ── Content types ─────────────────────────────────────────────────────────

  define(
    "Content types",
    "page",
    "Page",
    "Landing or content page built from sections. Renders at its full slug; the story `home` renders at /.",
    () => ({
      body: sectionBloks("Body", { description: "Page sections, top to bottom." }),
      ...seo,
    }),
    { is_nestable: false, is_root: true, preview_field: "seo_title" },
  );

  define(
    "Content types",
    "site_config",
    "Site config",
    'Global settings: announcement bar, navigation, footer, error and cart copy. One story at slug "config"; never routable.',
    () => ({
      announcement: text("Announcement bar", {
        description: "Top banner. Shortcodes such as {free_shipping_threshold} insert live Shopify values.",
      }),
      nav_links: bloks("Navigation", ["nav_link", "nav_dropdown", "nav_products"]),
      nav_cta: bloks("Header button", ["nav_link"], { maximum: 1 }),
      "tab-footer": tab("Footer", ["footer_tagline", "footer_columns"]),
      footer_tagline: text("Footer tagline"),
      footer_columns: bloks("Footer columns", ["footer_column"], { maximum: 5 }),
      "tab-errors": tab("Error pages", ["not_found_headline", "not_found_text", "error_headline", "error_text"]),
      not_found_headline: text("404 headline"),
      not_found_text: textarea("404 text"),
      error_headline: text("500 headline"),
      error_text: textarea("500 text"),
      "tab-cart": tab("Cart", ["cart_title", "cart_empty_text", "cart_upsell_collection"]),
      cart_title: text("Cart title"),
      cart_empty_text: textarea("Empty cart text", {
        description: "Never type shipping amounts; use {free_shipping_threshold}.",
      }),
      cart_upsell_collection: shopify("Upsell collection", { kind: "collection" }),
    }),
    { is_nestable: false, is_root: true, preview_field: "announcement" },
  );

  define(
    "Content types",
    "product_content",
    "Product content",
    "Editorial content for a Shopify product. Lives in /products; slug must equal the Shopify product handle. Shopify owns price, variants, and availability.",
    () => ({
      product: shopify("Shopify product", {
        description: "The product this story belongs to (slug = handle is the fallback).",
      }),
      headline: text("Headline"),
      story: richtext("Story"),
      "tab-sections": tab("Sections", ["body"]),
      body: sectionBloks("Body", { description: "Optional sections below the product details." }),
    }),
    { is_nestable: false, is_root: true, preview_field: "headline" },
  );

  define(
    "Content types",
    "collection_content",
    "Collection content",
    "Marketing content for a Shopify collection page. Lives in /collections; slug must equal the Shopify collection handle.",
    () => ({
      collection: shopify("Shopify collection", {
        description: "The collection this story belongs to (slug = handle is the fallback).",
        kind: "collection",
      }),
      eyebrow: text("Eyebrow"),
      headline: text("Headline", { description: "Replaces the collection title as the page heading." }),
      intro: textarea("Intro"),
      image: asset("Hero image"),
      "tab-promos": tab("Promo tiles", ["promo_tiles"]),
      promo_tiles: bloks("Promo tiles", ["promo_tile"], {
        description: "Cards placed between products on the first page of the grid.",
      }),
      "tab-sections": tab("Sections", ["body"]),
      body: sectionBloks("Body", { description: "Optional sections below the product grid." }),
      ...seo,
    }),
    { is_nestable: false, is_root: true, preview_field: "headline" },
  );

  define(
    "Content types",
    "doc_page",
    "Doc page",
    'Help or legal page (lives in /help or /legal). "Shopify policy" mirrors the published body into that Shopify policy through the webhook.',
    () => ({
      title: text("Title", { required: true }),
      intro: textarea("Intro"),
      last_updated: datetime("Last updated", { disable_time: true }),
      body: bloks("Body", ["rich_text", "faq_accordion", "size_table", "callout", "shipping_rates"]),
      shopify_policy: option(
        "Shopify policy",
        [
          ["none", "None"],
          ["refund", "Refund policy"],
          ["shipping", "Shipping policy"],
          ["privacy", "Privacy policy"],
          ["terms", "Terms of service"],
          ["contact", "Contact information"],
        ],
        "none",
        { description: "On publish, the body is rendered to HTML and written to this Shopify policy. One story per policy." },
      ),
      ...seo,
    }),
    { is_nestable: false, is_root: true, preview_field: "title" },
  );

  // ── Sections (any page body) ──────────────────────────────────────────────

  define(
    "Sections",
    "hero",
    "Hero",
    "Opening statement with buttons, an optional image and an optional featured product.",
    () => ({
      eyebrow: text("Eyebrow"),
      headline: text("Headline", { required: true }),
      subline: textarea("Subline"),
      buttons: bloks("Buttons", ["button"], { maximum: 2 }),
      "tab-media": tab("Media", ["image", "product"]),
      image: asset("Image"),
      product: shopify("Featured product"),
    }),
    { preview_field: "headline" },
  );

  define(
    "Sections",
    "rich_text",
    "Rich text",
    "Free-form text. Shortcodes such as {free_shipping_threshold} insert live Shopify values.",
    () => ({ text: richtext("Text") }),
  );

  define(
    "Sections",
    "product_grid",
    "Product grid",
    "Products from a Shopify collection or hand-picked products, with live prices.",
    () => ({
      headline: text("Headline"),
      collection: shopify("Collection", {
        description: "Collection to list. Ignored when products are hand-picked.",
        kind: "collection",
      }),
      products: shopify("Hand-picked products", { limit: 12 }),
      limit: number("Max products", { default_value: "8", max_value: 48, min_value: 1 }),
    }),
    { preview_field: "headline" },
  );

  define(
    "Sections",
    "feature_list",
    "Feature list",
    "Row of short feature tiles.",
    () => ({
      headline: text("Headline"),
      items: bloks("Features", ["feature_item"]),
    }),
    { preview_field: "headline" },
  );

  define(
    "Sections",
    "image_gallery",
    "Image gallery",
    "Image strip or lookbook.",
    () => ({
      headline: text("Headline"),
      images: multiasset("Images"),
      caption: text("Caption"),
    }),
    { preview_field: "headline" },
  );

  define(
    "Sections",
    "cta_banner",
    "CTA banner",
    "Closing call to action.",
    () => ({
      headline: text("Headline", { required: true }),
      text: textarea("Text"),
      buttons: bloks("Buttons", ["button"], { maximum: 2 }),
    }),
    { preview_field: "headline" },
  );

  // ── Elements (nested only) ────────────────────────────────────────────────

  define(
    "Elements",
    "button",
    "Button",
    "Call-to-action button.",
    () => ({
      label: text("Label", { required: true }),
      link: multilink("Link"),
      style: option("Style", ["primary", "secondary"], "primary"),
    }),
    { preview_field: "label" },
  );

  define(
    "Elements",
    "nav_link",
    "Nav link",
    "Navigation or footer link.",
    () => ({ label: text("Label", { required: true }), link: multilink("Link") }),
    { preview_field: "label" },
  );

  define(
    "Elements",
    "nav_dropdown",
    "Nav dropdown",
    "Top-level menu item that opens a short list of links.",
    () => ({ label: text("Label", { required: true }), links: bloks("Links", ["nav_link"]) }),
    { preview_field: "label" },
  );

  define(
    "Elements",
    "nav_products",
    "Nav products",
    "Top-level menu item that opens a product menu with live Shopify titles, images and prices.",
    () => ({
      label: text("Label", { required: true }),
      collection: shopify("Collection", { kind: "collection" }),
      show_all_label: text("Shop all label", { default_value: "Shop all" }),
    }),
    { preview_field: "label" },
  );

  define(
    "Elements",
    "footer_column",
    "Footer column",
    "Titled list of footer links.",
    () => ({ title: text("Title"), links: bloks("Links", ["nav_link"]) }),
    { preview_field: "title" },
  );

  define(
    "Elements",
    "feature_item",
    "Feature item",
    "One tile in a Feature list.",
    () => ({ title: text("Title", { required: true }), text: textarea("Text"), image: asset("Icon or image") }),
    { preview_field: "title" },
  );

  define(
    "Elements",
    "promo_tile",
    "Promo tile",
    "Marketing card inside a collection grid, the size of one product card.",
    () => ({
      position: number("Position", {
        default_value: "3",
        description: "Placed after this many products (0 = first cell).",
        max_value: 24,
        min_value: 0,
      }),
      headline: text("Headline", { required: true }),
      text: textarea("Text"),
      link: multilink("Link"),
      image: asset("Image"),
    }),
    { preview_field: "headline" },
  );

  // ── Docs (help/legal page body) ───────────────────────────────────────────

  define(
    "Docs",
    "faq_accordion",
    "FAQ accordion",
    "Questions and answers. Synced to Shopify policies as headings and paragraphs.",
    () => ({ headline: text("Headline"), items: bloks("Questions", ["faq_item"]) }),
    { preview_field: "headline" },
  );

  define(
    "Docs",
    "faq_item",
    "FAQ item",
    "One question and its answer.",
    () => ({ question: text("Question", { required: true }), answer: richtext("Answer") }),
    { preview_field: "question" },
  );

  define(
    "Docs",
    "size_table",
    "Size table",
    "Measurement table (first row is the header).",
    () => ({ headline: text("Headline"), unit_note: text("Unit note"), table: table("Table") }),
    { preview_field: "headline" },
  );

  define(
    "Docs",
    "callout",
    "Callout",
    'Highlighted note. Tick "Internal note" for review notes that must never reach Shopify.',
    () => ({
      tone: option("Tone", ["info", "warning"], "info"),
      text: richtext("Text"),
      internal_note: boolean("Internal note", { description: "Hidden from the Shopify policy sync." }),
    }),
    { preview_field: "tone" },
  );

  define(
    "Docs",
    "shipping_rates",
    "Shipping rates",
    "Live table of shipping methods, prices, conditions and countries read from Shopify. Nothing to type: change rates in Shopify.",
    () => ({ headline: text("Headline"), note: text("Note") }),
    { preview_field: "headline" },
  );
}

/**
 * Seed stories, used by --seed-missing (creates only stories that don't exist) and
 * --overwrite-stories (replaces them wholesale). Edit the copy freely.
 *
 * @param {object} h helpers: blok(component, values), link(url), doc(...paragraphs), pick(kind, handles)
 * @returns {Promise<Array<{ full_slug: string, name: string, slug: string, content?: object, is_folder?: boolean, default_root?: string, parent?: string }>>}
 */
export async function seedStories({ blok, doc, link }) {
  return [
    {
      content: {
        announcement: "Free shipping over {free_shipping_threshold}",
        component: "site_config",
        error_headline: "Something went wrong",
        error_text: "Please try again in a moment.",
        footer_columns: [
          blok("footer_column", {
            links: [
              blok("nav_link", { label: "Shipping", link: link("/help/shipping") }),
              blok("nav_link", { label: "Returns", link: link("/help/returns") }),
            ],
            title: "Help",
          }),
        ],
        footer_tagline: "",
        nav_cta: [],
        nav_links: [blok("nav_link", { label: "Shop", link: link("/collections/all") })],
        not_found_headline: "Page not found",
        not_found_text: "The page you're looking for doesn't exist.",
      },
      full_slug: "config",
      name: "Config",
      slug: "config",
    },
    {
      content: {
        body: [
          blok("hero", {
            buttons: [blok("button", { label: "Shop all", link: link("/collections/all"), style: "primary" })],
            eyebrow: "",
            headline: "Welcome to the store",
            subline: "Edit this page in Storyblok's Visual Editor.",
          }),
          blok("product_grid", { collection: "", headline: "Featured", limit: "8", products: "" }),
        ],
        component: "page",
        seo_description: "",
        seo_title: "",
      },
      full_slug: "home",
      name: "Home",
      slug: "home",
    },
    { default_root: "product_content", full_slug: "products", is_folder: true, name: "Products", slug: "products" },
    { default_root: "collection_content", full_slug: "collections", is_folder: true, name: "Collections", slug: "collections" },
    { default_root: "doc_page", full_slug: "help", is_folder: true, name: "Help", slug: "help" },
    { default_root: "doc_page", full_slug: "legal", is_folder: true, name: "Legal", slug: "legal" },
    {
      content: {
        body: [
          blok("rich_text", {
            text: doc(
              "Orders over {free_shipping_threshold} ship free. We ship to {shipping_countries}.",
            ),
          }),
          blok("shipping_rates", { headline: "Rates at a glance", note: "" }),
        ],
        component: "doc_page",
        intro: "How and where we ship.",
        shopify_policy: "none",
        title: "Shipping",
      },
      full_slug: "help/shipping",
      name: "Shipping",
      parent: "help",
      slug: "shipping",
    },
  ];
}
