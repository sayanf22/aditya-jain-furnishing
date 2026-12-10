// Finds a page with designs on it: starts at a type page and follows the
// first type card on each page until one lists designs (#products-title).
// Used by the measurement scripts so they all measure the same design page.
//   node scripts/find-design-page.mjs [base] [start path]   prints the path
import { pathToFileURL } from "node:url";

export async function findDesignPage(base, start = "/collection/curtains-blinds") {
  let path = start;
  for (let hop = 0; hop < 8; hop++) {
    const html = await (await fetch(new URL(path, base), { signal: AbortSignal.timeout(60_000) })).text();
    if (html.includes('id="products-title"')) return path;
    const card = html.match(/<a[^>]*\bhref="([^"]+)"[^>]*\bclass="type-card[\s"]/);
    if (!card) break;
    path = card[1];
  }
  throw new Error(`no page with designs found from ${start}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  console.log(await findDesignPage(process.argv[2] ?? "http://localhost:8787", process.argv[3]));
}
