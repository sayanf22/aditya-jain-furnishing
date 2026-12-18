// One image edit request for the interactive room (the "room-photo-edits" Kiro skill), shared by the
// generate-*.mjs and key-wall.mjs scripts. Model and fields follow the OpenAI image generation guide
// (developers.openai.com/api/docs/guides/image-generation, read 18 Dec 2026): gpt-image-2.6-sunburst on
// POST /v1/images/edits, multipart with image[] (the room first, then the references), markup (a
// transparent PNG with red outlines), prompt, size 1280x720, quality, complexity and output_format png.
// One image per request. The key comes from openai-key.mjs and is never printed or logged.
//
//   spentUsd()          the total of `usd` over every usage*.json under .stock (all requests so far)
//   guard(next)         throws when spentUsd() + next would pass the budget (CAP_USD)
//   edit({ dir, look, images, markup, prompt, quality, complexity, dry, again })
//     images: [{ buf | file, name }], in order; markup: { buf | file, name? } or null.
//     dry: print the prompt and the images, send nothing. again: request a look that already has a raw;
//     the old raw and its usage are kept as raw-<look>-v<n>.png / usage-<look>-v<n>.json.
//     Writes <dir>/raw-<look>.png and <dir>/usage-<look>.json ({ quality, complexity, usd, usage, prompt }).
import { readFile, writeFile, mkdir, rename, access, readdir } from "node:fs/promises";
import path from "node:path";
import { openaiKey } from "./openai-key.mjs";

// The user's budget for every image request (Rs 800, Dec 2026), including what is already spent.
export const CAP_USD = 8.5;
const STOCK = ".stock";
const MODEL = "gpt-image-2.6-sunburst";
// Prices per 1M tokens for gpt-image-2.6-sunburst (developers.openai.com/api/docs/pricing, 18 Dec 2026):
// text input 5, image input 8, image output 30.
const usdOf = (u = {}) => ((u.input_tokens_details?.text_tokens ?? 0) * 5 + (u.input_tokens_details?.image_tokens ?? 0) * 8 + (u.output_tokens ?? 0) * 30) / 1e6;

const exists = (p) => access(p).then(() => true, () => false);

async function* walk(dir) {
  for (const e of await readdir(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) yield* walk(p);
    else if (/^usage.*\.json$/i.test(e.name)) yield p;
  }
}

export async function spentUsd() {
  let total = 0;
  for await (const p of walk(STOCK)) {
    const usd = JSON.parse(await readFile(p, "utf8")).usd;
    if (typeof usd === "number") total += usd;
  }
  return total;
}

export async function guard(next = 0.15) {
  const spent = await spentUsd();
  if (spent + next > CAP_USD) throw new Error(`Budget: $${spent.toFixed(4)} spent; one more request (about $${next}) would pass the $${CAP_USD} cap. Ask the user first.`);
  return spent;
}

const bytes = async (img) => img.buf ?? (await readFile(img.file));

export async function edit({ dir, look, images, markup = null, prompt, quality = "xhigh", complexity = "medium", dry = false, again = false }) {
  if (!dir || !look || !images?.length || !prompt) throw new Error("edit() needs dir, look, images and prompt");
  if (dry) {
    console.log(`${look} (dry run, nothing sent): ${quality}/${complexity}, images: ${images.map((i) => i.name).join(", ")}${markup ? `, markup: ${markup.name ?? "markup.png"}` : ""}`);
    console.log(prompt);
    return null;
  }
  const raw = `${dir}/raw-${look}.png`;
  const usagePath = `${dir}/usage-${look}.json`;
  if ((await exists(raw)) && !again) throw new Error(`${raw} exists; add --again to request this look once more.`);
  await guard();
  await mkdir(dir, { recursive: true });
  if (await exists(raw)) {
    let n = 1;
    while ((await exists(`${dir}/raw-${look}-v${n}.png`)) || (await exists(`${dir}/usage-${look}-v${n}.json`))) n++;
    await rename(raw, `${dir}/raw-${look}-v${n}.png`);
    if (await exists(usagePath)) await rename(usagePath, `${dir}/usage-${look}-v${n}.json`);
    console.log(`  kept the earlier raw as raw-${look}-v${n}.png`);
  }

  const form = new FormData();
  form.append("model", MODEL);
  for (const img of images) form.append("image[]", new Blob([await bytes(img)], { type: "image/png" }), img.name);
  if (markup) form.append("markup", new Blob([await bytes(markup)], { type: "image/png" }), markup.name ?? "markup.png");
  form.append("prompt", prompt);
  form.append("size", "1280x720");
  form.append("quality", quality);
  form.append("complexity", complexity);
  form.append("output_format", "png");

  const key = await openaiKey();
  const started = Date.now();
  const send = () => fetch("https://api.openai.com/v1/images/edits", { method: "POST", headers: { Authorization: `Bearer ${key}` }, body: form });
  let res = await send();
  if (res.status === 429) {
    console.log(`  ${look}: HTTP 429 (rate limit), waiting 60 s and sending once more`);
    await new Promise((r) => setTimeout(r, 60_000));
    res = await send();
  }
  const body = await res.json().catch(() => ({}));
  if (!res.ok || !body.data?.[0]?.b64_json) throw new Error(`${look}: HTTP ${res.status} ${JSON.stringify(body.error ?? body).slice(0, 800)}`);
  await writeFile(raw, Buffer.from(body.data[0].b64_json, "base64"));
  const u = body.usage ?? {};
  const usd = Number(usdOf(u).toFixed(4));
  await writeFile(usagePath, JSON.stringify({ quality, complexity, usd, usage: u, prompt }, null, 1));
  const spent = await spentUsd();
  console.log(`${look} ok ${((Date.now() - started) / 1000).toFixed(0)} s ${quality}/${complexity} $${usd.toFixed(4)}; spent so far $${spent.toFixed(4)} of $${CAP_USD}`);
  return { raw, usd, spent };
}
