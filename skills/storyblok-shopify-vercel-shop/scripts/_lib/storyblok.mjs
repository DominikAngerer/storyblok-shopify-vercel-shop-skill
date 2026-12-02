// Storyblok Management API (MAPI) and Content Delivery API (CDN) helpers.
import { loadEnv, requireEnv, sleep } from "./env.mjs";

const env = loadEnv();

const CDN_HOSTS = {
  ap: "api-ap.storyblok.com",
  ca: "api-ca.storyblok.com",
  cn: "app.storyblokchina.cn",
  eu: "api.storyblok.com",
  us: "api-us.storyblok.com",
};

export function region() {
  return env.STORYBLOK_REGION ?? "eu";
}

function cdnBase() {
  return `https://${CDN_HOSTS[region()] ?? CDN_HOSTS.eu}/v2/cdn`;
}

// EU uses mapi.storyblok.com; the other regions serve MAPI from their API host.
function mapiBase() {
  const host = region() === "eu" ? "mapi.storyblok.com" : (CDN_HOSTS[region()] ?? "mapi.storyblok.com");
  return `https://${host}/v1/spaces/${env.STORYBLOK_SPACE_ID}`;
}

export function spaceId() {
  return env.STORYBLOK_SPACE_ID;
}

let lastRequest = 0;

// MAPI allows roughly 3 requests per second on most plans (lower on some); 429s back off and retry.
export async function mapi(method, path, body) {
  requireEnv("STORYBLOK_PERSONAL_ACCESS_TOKEN", "STORYBLOK_SPACE_ID");
  for (let attempt = 0; attempt < 8; attempt++) {
    const wait = 350 - (Date.now() - lastRequest);
    if (wait > 0) await sleep(wait);
    lastRequest = Date.now();
    const res = await fetch(path.startsWith("http") ? path : mapiBase() + path, {
      body: body ? JSON.stringify(body) : undefined,
      headers: {
        Authorization: env.STORYBLOK_PERSONAL_ACCESS_TOKEN,
        "Content-Type": "application/json",
      },
      method,
    });
    if (res.status === 429) {
      await sleep(1000 * (attempt + 1));
      continue;
    }
    const text = await res.text();
    if (!res.ok) throw new Error(`${method} ${path} -> ${res.status}: ${text.slice(0, 500)}`);
    try {
      return text ? JSON.parse(text) : {};
    } catch {
      return { raw: text };
    }
  }
  throw new Error(`Rate limited too often: ${path}`);
}

// Paginates a MAPI collection endpoint (stories, components, …).
export async function mapiAll(path, key, perPage = 100) {
  const items = [];
  for (let page = 1; ; page++) {
    const sep = path.includes("?") ? "&" : "?";
    const res = await mapi("GET", `${path}${sep}per_page=${perPage}&page=${page}`);
    const batch = res[key] ?? [];
    items.push(...batch);
    if (batch.length < perPage) return items;
  }
}

export async function cdn(path, params) {
  const search = new URLSearchParams({ cv: String(Date.now()), ...params });
  const res = await fetch(`${cdnBase()}/${path}?${search}`);
  if (!res.ok) throw new Error(`CDN ${path} -> ${res.status}`);
  return res.json();
}

export async function findStory(fullSlug) {
  const { stories } = await mapi("GET", `/stories?with_slug=${encodeURIComponent(fullSlug)}`);
  return stories.find((story) => story.full_slug.replace(/\/$/, "") === fullSlug);
}

export async function getStory(fullSlug) {
  const ref = await findStory(fullSlug);
  return ref ? (await mapi("GET", `/stories/${ref.id}`)).story : undefined;
}

// Publishing a story that has unpublished editor changes would ship those drafts too.
export function isCleanlyPublished(story) {
  return Boolean(story.published && !story.unpublished_changes);
}

// Read-modify-write save: publishes only when the story was cleanly published before.
export async function saveStoryContent(story, content) {
  const publish = isCleanlyPublished(story);
  await mapi("PUT", `/stories/${story.id}`, {
    force_update: "1",
    story: { content },
    ...(publish ? { publish: 1 } : {}),
  });
  return publish ? "saved + published" : "saved as draft (story had unpublished changes)";
}

// Creates a story, or replaces an existing one wholesale (new _uids, editor changes lost).
export async function overwriteStory({
  content,
  default_root,
  full_slug,
  is_folder = false,
  name,
  parent_id = 0,
  slug,
}) {
  const existing = await findStory(full_slug);
  const story = {
    is_folder,
    name,
    parent_id,
    slug,
    ...(content ? { content } : {}),
    ...(default_root ? { default_root } : {}),
  };
  const publish = is_folder ? {} : { publish: 1 };
  const kind = is_folder ? "folder" : "story";
  if (existing) {
    const res = await mapi("PUT", `/stories/${existing.id}`, { force_update: "1", story, ...publish });
    console.log(`overwrote ${kind} ${full_slug}`);
    return res.story;
  }
  const res = await mapi("POST", "/stories", { story, ...publish });
  console.log(`created ${kind} ${full_slug}`);
  return res.story;
}

export async function warnOverwrite(slugs) {
  const line = "!".repeat(72);
  console.warn(`\n${line}\n--overwrite-stories: these stories are replaced wholesale and published.`);
  console.warn("New _uids are generated and every editor change to them is lost:");
  for (const slug of slugs) console.warn(`  - ${slug}`);
  console.warn(`Press Ctrl+C within 5 seconds to abort.\n${line}\n`);
  await sleep(5000);
}
