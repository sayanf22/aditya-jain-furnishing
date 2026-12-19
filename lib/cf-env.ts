// The Cloudflare bindings (D1 and the rest) for server code.
//
// In production and during `next build` this is just getCloudflareContext().env.
//
// In `next dev`, initOpenNextCloudflareForDev (next.config.ts) starts one local runtime (Miniflare and
// workerd) and keeps its bindings for the life of the dev server. If that runtime restarts, for example
// because its workerd process stopped, every binding from before throws "Attempted to use poisoned
// stub", and each page fails until the dev server restarts. So in development only, a poisoned
// binding is dropped and OpenNext asked for fresh ones (getCloudflareContext starts a new local
// runtime when none is kept).
import { getCloudflareContext } from "@opennextjs/cloudflare";

// The key OpenNext keeps the context under (@opennextjs/cloudflare dist/api/cloudflare-context.js).
const CONTEXT = Symbol.for("__cloudflare-context__");
// One refresh at a time: requests that find the bindings poisoned together share one new runtime.
let refreshing: Promise<CloudflareEnv> | null = null;

export async function cfEnv(): Promise<CloudflareEnv> {
  const { env } = await getCloudflareContext({ async: true });
  if (process.env.NODE_ENV !== "development") return env;
  try {
    // Reading any property of a binding is enough to find out: a poisoned one throws on access
    // (env.DB itself still reads fine). Nothing is sent to the database.
    void env.DB.prepare;
    return env;
  } catch (error) {
    if (!/poisoned stub/i.test(String(error))) throw error;
    refreshing ??= (async () => {
      console.warn("[cf-env] The local Cloudflare runtime restarted; getting fresh bindings.");
      delete (globalThis as Record<symbol, unknown>)[CONTEXT];
      return (await getCloudflareContext({ async: true })).env;
    })().finally(() => {
      refreshing = null;
    });
    return refreshing;
  }
}
