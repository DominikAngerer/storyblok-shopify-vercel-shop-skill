// Component schema builders and an authoritative, diffing component sync for Storyblok.
import { mapi, mapiAll } from "./storyblok.mjs";

// Placeholder replaced with the real "Sections" group UUID at sync time.
export const SECTIONS_GROUP = "__SECTIONS_GROUP_UUID__";
export const SECTIONS_GROUP_NAME = "Sections";

// Field `pos` follows call order, so each component's schema is built from a fresh counter.
export function createRegistry() {
  const components = [];
  let pos = 0;
  const field = (type, display_name, extra = {}) => ({ display_name, pos: pos++, type, ...extra });
  const fields = {
    asset: (name, extra) => field("asset", name, { filetypes: ["images"], ...extra }),
    // Nested bloks restricted to a list of component names.
    bloks: (name, whitelist, extra = {}) =>
      field("bloks", name, {
        component_whitelist: whitelist,
        restrict_components: true,
        restrict_type: "",
        ...extra,
      }),
    boolean: (name, extra) => field("boolean", name, extra),
    datetime: (name, extra) => field("datetime", name, extra),
    field,
    markdown: (name, extra) => field("markdown", name, extra),
    multiasset: (name, extra) => field("multiasset", name, { filetypes: ["images"], ...extra }),
    multilink: (name, extra) =>
      field("multilink", name, {
        allow_target_blank: true,
        asset_link_type: false,
        email_link_type: true,
        ...extra,
      }),
    number: (name, extra) => field("number", name, extra),
    // values: ["a", "b"] or [["value", "Label"], …]
    option: (name, values, defaultValue, extra) =>
      field("option", name, {
        default_value: defaultValue,
        exclude_empty_option: true,
        options: values.map((value) =>
          Array.isArray(value)
            ? { name: value[1], value: value[0] }
            : { name: value[0].toUpperCase() + value.slice(1), value },
        ),
        source: "self",
        use_uuid: true,
        ...extra,
      }),
    richtext: (name, extra) => field("richtext", name, extra),
    // Any component in the "Sections" group: new sections show up without touching this field.
    sectionBloks: (name, extra = {}) =>
      field("bloks", name, {
        component_group_whitelist: [SECTIONS_GROUP],
        restrict_components: true,
        restrict_type: "groups",
        ...extra,
      }),
    tab: (name, keys) => field("tab", name, { keys }),
    table: (name, extra) => field("table", name, extra),
    text: (name, extra) => field("text", name, extra),
    textarea: (name, extra) => field("textarea", name, extra),
  };
  const define = (group, name, display_name, description, buildSchema, extra = {}) => {
    components.push({
      build: () => {
        pos = 0;
        return buildSchema();
      },
      description,
      display_name,
      group,
      name,
      ...extra,
    });
  };
  return { components, define, fields };
}

function matches(want, have) {
  if (want === null || want === undefined || want === "" || want === false) {
    return have === want || have === null || have === undefined || have === "" || have === false;
  }
  if (Array.isArray(want)) {
    return (
      Array.isArray(have) &&
      have.length === want.length &&
      want.every((item, i) => matches(item, have[i]))
    );
  }
  if (typeof want === "object") {
    return (
      Boolean(have) &&
      typeof have === "object" &&
      Object.keys(want).every((key) => matches(want[key], have[key]))
    );
  }
  return String(want) === String(have);
}

function diffComponent(existing, body) {
  const changes = [];
  for (const key of Object.keys(body)) {
    if (key !== "schema" && !matches(body[key], existing[key])) changes.push(key);
  }
  const have = existing.schema ?? {};
  for (const key of Object.keys(body.schema)) {
    if (!(key in have)) changes.push(`+${key}`);
    else if (!matches(body.schema[key], have[key])) changes.push(`~${key}`);
  }
  for (const key of Object.keys(have)) if (!(key in body.schema)) changes.push(`-${key}`);
  return changes;
}

export async function listComponents() {
  return (await mapi("GET", "/components")).components;
}

export async function listStories(params = "") {
  return mapiAll(`/stories${params ? `?${params}` : ""}`, "stories");
}

// Offline summary of a model, for --dry-run without credentials.
export function printModel(definitions) {
  const byGroup = new Map();
  for (const definition of definitions) {
    const list = byGroup.get(definition.group) ?? [];
    list.push(definition);
    byGroup.set(definition.group, list);
  }
  for (const [group, list] of byGroup) {
    console.log(`\n${group}`);
    for (const definition of list) {
      const schema = definition.build();
      const keys = Object.keys(schema).filter((key) => schema[key].type !== "tab");
      const root = definition.is_root ? " (content type)" : "";
      console.log(`  ${definition.name}${root}: ${keys.join(", ")}`);
    }
  }
  console.log(`\n${definitions.length} components`);
}

// Schemas are replaced wholesale: fields added only in the Storyblok UI are removed.
// Review `-field` lines in the dry-run diff before a real sync, and add such fields to the model first.
export async function syncComponents(definitions, { dryRun = false } = {}) {
  const { component_groups: groups } = await mapi("GET", "/component_groups");
  const groupUuid = {};
  for (const name of new Set(definitions.map((c) => c.group))) {
    let group = groups.find((g) => g.name === name);
    if (!group && dryRun) {
      console.log(`[dry] would create group ${name}`);
      group = { uuid: `<new ${name} group>` };
    } else if (!group) {
      group = (await mapi("POST", "/component_groups", { component_group: { name } })).component_group;
      console.log(`created group ${name}`);
    }
    groupUuid[name] = group.uuid;
  }
  const sectionsUuid =
    groupUuid[SECTIONS_GROUP_NAME] ?? groups.find((g) => g.name === SECTIONS_GROUP_NAME)?.uuid;
  const existing = await listComponents();
  const prefix = dryRun ? "[dry] " : "";
  let changed = 0;
  for (const definition of definitions) {
    const schema = JSON.parse(
      JSON.stringify(definition.build()).replaceAll(`"${SECTIONS_GROUP}"`, JSON.stringify(sectionsUuid)),
    );
    const body = {
      color: definition.color ?? null,
      component_group_uuid: groupUuid[definition.group],
      description: definition.description,
      display_name: definition.display_name,
      is_nestable: definition.is_nestable ?? true,
      is_root: definition.is_root ?? false,
      name: definition.name,
      preview_field: definition.preview_field ?? null,
      schema,
    };
    const current = existing.find((c) => c.name === definition.name);
    if (!current) {
      changed++;
      console.log(`${prefix}create ${definition.name}`);
      if (!dryRun) await mapi("POST", "/components", { component: body });
      continue;
    }
    const changes = diffComponent(current, body);
    if (!changes.length) {
      console.log(`unchanged ${definition.name}`);
      continue;
    }
    changed++;
    const removals = changes.filter((c) => c.startsWith("-"));
    console.log(`${prefix}update ${definition.name}: ${changes.join(" ")}`);
    if (removals.length) {
      console.log(`  ! ${removals.join(" ")} exist in Storyblok but not in the model and will be removed`);
    }
    if (!dryRun) await mapi("PUT", `/components/${current.id}`, { component: body });
  }
  console.log(`${prefix}${changed} of ${definitions.length} components ${dryRun ? "would change" : "changed"}`);
  return existing;
}
