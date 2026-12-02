// Shared helpers for the skill's scripts. No dependencies beyond Node 20+.
import fs from "node:fs";
import path from "node:path";

// The storefront project is the nearest directory (from cwd upwards) that has a package.json.
// Run the scripts from the project root, or pass --root <dir>.
export function findProjectRoot(args = process.argv.slice(2)) {
  const explicit = flagValue(args, "--root");
  if (explicit) return path.resolve(explicit);
  let dir = process.cwd();
  while (true) {
    if (fs.existsSync(path.join(dir, "package.json"))) return dir;
    const parent = path.dirname(dir);
    if (parent === dir) return process.cwd();
    dir = parent;
  }
}

export const ROOT = findProjectRoot();
export const CACHE_DIR = path.join(ROOT, ".cache");

function parseValue(raw) {
  const value = raw.trim();
  const quote = value[0];
  if (quote === '"' || quote === "'") {
    const end = value.indexOf(quote, 1);
    if (end > 0) return value.slice(1, end);
  }
  return value.replace(/\s+#.*$/, "");
}

// Precedence: shell environment, then <root>/.env.local, then <root>/.env. Values are never printed.
let loaded = false;
export function loadEnv() {
  if (loaded) return process.env;
  loaded = true;
  for (const name of [".env.local", ".env"]) {
    const file = path.join(ROOT, name);
    if (!fs.existsSync(file)) continue;
    for (const line of fs.readFileSync(file, "utf8").split("\n")) {
      const match = line.match(/^\s*(?:export\s+)?([A-Z0-9_]+)\s*=(.*)$/);
      if (!match || process.env[match[1]]) continue;
      const value = parseValue(match[2]);
      if (value) process.env[match[1]] = value;
    }
  }
  return process.env;
}

export function missingEnv(...names) {
  loadEnv();
  return names.filter((name) => !process.env[name]);
}

export class UsageError extends Error {}

// Throws a UsageError that `run()` prints without a stack trace.
export function requireEnv(...names) {
  const missing = missingEnv(...names);
  if (!missing.length) return;
  throw new UsageError(
    `Missing env: ${missing.join(", ")}.\nSet them in ${path.join(ROOT, ".env.local")} (or the shell) and run again.`,
  );
}

export function flagValue(args, flag) {
  const index = args.indexOf(flag);
  if (index !== -1) return args[index + 1];
  const inline = args.find((arg) => arg.startsWith(`${flag}=`));
  return inline ? inline.slice(flag.length + 1) : undefined;
}

export function readCache(name) {
  const file = path.join(CACHE_DIR, name);
  return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : null;
}

// .cache/ must be git-ignored; files are written with mode 600.
export function writeCache(name, data) {
  const file = path.join(CACHE_DIR, name);
  fs.mkdirSync(path.dirname(file), { mode: 0o700, recursive: true });
  fs.writeFileSync(file, JSON.stringify(data, null, 2), { mode: 0o600 });
  fs.chmodSync(file, 0o600);
  return file;
}

export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Prints usage for --help/-h, then runs main() and turns UsageErrors into a clean exit 1.
export async function run(usage, main) {
  const args = process.argv.slice(2);
  if (args.includes("--help") || args.includes("-h")) {
    console.log(usage.trim());
    return;
  }
  try {
    await main(args);
  } catch (error) {
    if (error instanceof UsageError) {
      console.error(error.message);
      process.exitCode = 1;
      return;
    }
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  }
}
