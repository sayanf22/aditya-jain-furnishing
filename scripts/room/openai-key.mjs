// The OpenAI key for the room image scripts (generate-curtains.mjs, generate-cushions.mjs): the
// OPENAI_API_KEY environment variable if set, else the key saved on this computer in
// .secrets/openai.key (gitignored; the user asked for it to be kept for reuse, Dec 2026).
// Not kept in .env* or .dev.vars: OpenNext copies .env* values into the Worker build.
// The key is never printed, logged or written anywhere else.
import { readFile } from "node:fs/promises";

export async function openaiKey() {
  const fromEnv = process.env.OPENAI_API_KEY?.trim();
  if (fromEnv) return fromEnv;
  const saved = await readFile(".secrets/openai.key", "utf8").then((s) => s.trim(), () => "");
  if (!saved) throw new Error("No OpenAI key: put it in .secrets/openai.key or set OPENAI_API_KEY.");
  return saved;
}
