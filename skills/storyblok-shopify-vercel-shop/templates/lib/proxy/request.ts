// TEMPLATE (storyblok-shopify-vercel-shop skill): the in-memory stale-while-revalidate cache behind the
// Proxy 404 checks (Storyblok slugs, Shopify handles). Wire-up: references/app-wiring.md, "Real 404 status".
interface ProxyCacheEntry<T> {
  fetchedAt: number;
  value: T;
}

export interface ProxyCacheOptions<T> {
  freshMs: number;
  load: () => Promise<T>;
  maxStaleMs: number;
  retryMs: number;
}

export type ProxyCacheRead<T> = (options: {
  now?: number;
  waitUntil: (promise: Promise<unknown>) => void;
}) => Promise<T | null>;

// Proxy has no "use cache" scope, so values live in module memory per instance; webhooks cannot purge them.
// A read returns null when the value is unknown so callers fail open; stale values refresh in the background.
export function createProxyCache<T>({
  freshMs,
  load,
  maxStaleMs,
  retryMs,
}: ProxyCacheOptions<T>): ProxyCacheRead<T> {
  let cache: ProxyCacheEntry<T> | undefined;
  let lastAttemptAt = 0;
  let refreshing: Promise<ProxyCacheEntry<T> | undefined> | undefined;

  function refresh(now: number): Promise<ProxyCacheEntry<T> | undefined> {
    lastAttemptAt = now;
    refreshing ??= load()
      .then((value) => (cache = { fetchedAt: Date.now(), value }))
      .catch(() => undefined)
      .finally(() => {
        refreshing = undefined;
      });
    return refreshing;
  }

  return async ({ now = Date.now(), waitUntil }) => {
    const age = cache ? now - cache.fetchedAt : Infinity;
    if (age < freshMs) return cache!.value;

    if (!refreshing && now - lastAttemptAt < retryMs) {
      return age < maxStaleMs ? cache!.value : null;
    }
    const pending = refresh(now);
    if (age < maxStaleMs) {
      waitUntil(pending);
      return cache!.value;
    }
    return (await pending)?.value ?? null;
  };
}
