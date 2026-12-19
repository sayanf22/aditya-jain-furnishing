// Makes the interactive room's cushion looks (Home, "Interactive home décor") from the client's room
// photo with OpenAI's image edit endpoint: one request, one image, per look. Method and rules: the
// "room-photo-edits" Kiro skill (~/.kiro/skills/room-photo-edits/SKILL.md).
//
//   python scripts/room/cushion-mask.py; python scripts/room/cushion-refs.py; python scripts/room/cushion-request.py
//   node scripts/room/generate-cushions.mjs <look> [--quality xhigh|high] [--complexity low|medium] [--again]
//
// The key comes from openai-key.mjs (OPENAI_API_KEY, else the gitignored .secrets/openai.key) and is
// never printed or written anywhere. Model and fields follow the
// OpenAI image generation guide (gpt-image-2.6-sunburst, "where editing precision matters most", with
// a markup layer on POST /v1/images/edits). The images sent, in order:
//   1. the sofa part of the room photo, enlarged to 1280x720 (cushion-request.py), with a markup layer
//      that outlines the two pairs of cushions, one pair at each end of the sofa;
//   2. a close-up of the four cushions as they are now: the lighting reference;
//   3. the client's printed cushion fabric, cropped inside that cushion's face (cushion-refs.py);
//   4. the second fabric the client's photo pairs with it, cropped the same way (only when the photo
//      shows one: a photo of a whole row in one print re-covers all four in it, and a photo of the
//      print on its own leaves the plain beige cushions behind as they are).
// The room has a printed cushion in front of a plain one at each end, so one request re-covers all
// four, as the client's photo pairs them. The raw result goes to .stock/room/cushions/raw-<look>.png. A look that already has a raw
// is only requested again with --again, and the earlier raw is then kept as raw-<look>-v<n>.png.
// build-layers.py cushions takes only the cushions from the raw.
import { readFile, writeFile, rename, access } from "node:fs/promises";
import { openaiKey } from "./openai-key.mjs";

const DIR = ".stock/room/cushions";
const KEY = await openaiKey();

const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : fallback;
};
const look = process.argv[2];
const quality = arg("quality", "xhigh");
const complexity = arg("complexity", "medium");

// Per look, read off the client's photo: the print (design, colours, how big it is on the cushion,
// edge finish), what the photo puts behind it (`back`), and how that back cushion is lit (`backLight`).
// `back.kind`: "fabric" (a second fabric, the fourth image), "same" (the photo shows a row of cushions
// all in the print) or "keep" (the photo shows the print on its own: the plain beige ones stay).
const LOOKS = {
  abstract: {
    print:
      "an abstract print of dry-brushed horizontal strokes in charcoal navy and grey, broad flat hexagon shapes in pale grey and white, and patches of mustard yellow, printed on a matte woven cotton with a fine visible weave. Print it at the scale the third image shows (it is about four-fifths of one cushion's face): each pale hexagon shape is about a third of the cushion's width. The edges have a narrow piping covered in the same fabric.",
    back: {
      kind: "fabric",
      text: "a plain navy-blue velvet with a short, soft pile and a gentle sheen, the deep blue of the fourth image. The edges have a narrow piping in the same navy velvet.",
      pairing: "the printed cushion in front of a plain navy velvet one",
    },
    backLight:
      "The navy cushions behind are lit the way the beige ones are now: brightest along their top edge and on their outer side, towards the sofa arm, and falling into deep, warm shade where they go behind the printed cushion and down into the seat, and the printed cushion casts a soft shadow onto the navy one where it overlaps it. The velvet's short pile shows a soft, lighter sheen only where the light grazes it, along the top edge and the outer corner, and is a deep, rich navy everywhere else.",
  },
  jacobean: {
    print:
      "a Jacobean-style print of large curling leaf scrolls and stylised flowers in soft blue-grey and warm sand, with fine darker blue-grey outlines and trailing stems of small round buds, on a warm cream linen with a visible slubby weave, softly faded like watercolour. Print it at the scale the third image shows (it is about seven-tenths of one cushion's width): each large leaf scroll is about a third of the cushion's width. The edges have a narrow piping in plain pale sand.",
    back: {
      kind: "fabric",
      text: "a plain deep navy velvet with a short, soft pile and a faint sheen, as in the fourth image (which shows it in shade, so it looks almost black there; it is a deep navy). The edges have a narrow piping in the same navy velvet.",
      pairing: "the printed cushion in front of a plain navy velvet one",
    },
    backLight:
      "The navy cushions behind are lit the way the beige ones are now: brightest along their top edge and on their outer side, towards the sofa arm, and falling into deep, warm shade where they go behind the printed cushion and down into the seat, and the printed cushion casts a soft shadow onto the navy one where it overlaps it. The velvet's short pile shows a soft, lighter sheen only where the light grazes it, along the top edge and the outer corner, and is a deep, rich navy everywhere else.",
  },
  floral: {
    print:
      "a large-scale floral print of big pale-yellow and cream peonies and chrysanthemums with olive-yellow centres, long feathery yellow-green leaves, clusters of small white and pale-blue blossoms with fine dark stems, and teal-blue leaves, on a mid charcoal-grey ground, printed on a matte woven cotton with a fine visible weave. Print it at the scale the third image shows (it is about half of one cushion's face): each big yellow flower is about a quarter of the cushion's width. Plain seamed edges in the same fabric, no contrast piping.",
    back: {
      kind: "fabric",
      text: "a plain blue-grey linen, matte, with a soft, slightly slubby texture and a fine cross weave that shows lighter and darker threads, the colour of the fourth image. Plain seamed edges, no piping.",
      pairing: "the floral cushion beside a plain blue-grey linen one",
    },
    backLight:
      "The blue-grey linen cushions behind are lit the way the beige ones are now: brightest along their top edge and on their outer side, towards the sofa arm, and falling into deep, cool-grey shade where they go behind the printed cushion and down into the seat, and the printed cushion casts a soft shadow onto the linen one where it overlaps it. The linen is matte with no shine; its fine weave shows a little more where the light grazes it.",
  },
  kilim: {
    print:
      "a kilim-style geometric print set out in rectangular panels: stepped diamond medallions, hexagon medallions, zigzag bands, small crosses, stars and arrow motifs, in warm caramel brown, cream-white and a little dark brown, printed on a matte woven cotton with a soft, faintly brushed surface. Print it at the scale the third image shows (it is about two-thirds of one cushion's face): each large diamond medallion is about a third of the cushion's width. Plain seamed edges in the same fabric, no contrast piping.",
    back: {
      kind: "same",
      text: "the same kilim-style print as the front cushions, placed differently on each, so each cushion shows other panels of the design",
      pairing: "a whole row of cushions all in this one kilim print",
    },
    backLight:
      "The kilim cushions behind are lit the way the beige ones are now: brightest along their top edge and on their outer side, towards the sofa arm, and falling into deep, warm shade where they go behind the front cushion and down into the seat, and the front cushion casts a soft shadow onto the one behind where it overlaps it, so the two cushions in each pair stay clearly separate.",
  },
  lines: {
    print:
      "a print of overlapping bands of fine, parallel brush-stroke lines that cross at angles to form large diamonds and triangles, in warm taupe brown, slate blue-grey and soft grey on an off-white, matte woven cotton with a visible weave. Print it at the scale the third image shows (it is about four-fifths of one cushion's face): each diamond is about a third of the cushion's width. Plain seamed edges in the same fabric, no contrast piping.",
    back: {
      kind: "fabric",
      text: "the kilim-style geometric print of the fourth image: bands of stepped diamonds, zigzags, arrows, crosses and stars in warm caramel brown, taupe and cream-white, printed on a matte woven cotton. Print it at the scale the fourth image shows: each band is about a sixth of the cushion's height. Plain seamed edges, no contrast piping.",
      pairing: "the line-print cushion in front of a kilim-print one",
    },
    backLight:
      "The kilim cushions behind are lit the way the beige ones are now: brightest along their top edge and on their outer side, towards the sofa arm, and falling into deep, warm shade where they go behind the printed cushion and down into the seat, and the printed cushion casts a soft shadow onto the kilim one where it overlaps it.",
  },
  botanical: {
    print:
      "a bold, hand-painted botanical print of large daisies, spiky thistle flowers, fan-shaped flower heads, feathery leaves and stems of round berries, in black, charcoal and soft greys on a white, matte woven cotton canvas with a visible weave, with pale-grey shadow shapes painted in the background. Print it at the scale the third image shows (it is about four-fifths of one cushion's face): each large flower head is about a third of the cushion's width. Plain seamed edges in the same fabric, no contrast piping.",
    back: { kind: "keep", pairing: "this printed cushion on its own" },
    backLight:
      "The plain beige cushions behind keep exactly the light they have now: brightest at the top and on their outer side, falling into deep, warm brown shade behind the printed cushion and at the bottom.",
  },
};
if (!LOOKS[look]) throw new Error(`Pick one look: ${Object.keys(LOOKS).join(", ")}`);
const L = LOOKS[look];

const BACK = {
  fabric: `Re-cover the two plain beige cushions behind them in the fabric shown in the fourth image: ${L.back.text} Use the third and fourth images only for the fabrics' designs and colours.`,
  same: `Re-cover the two plain beige cushions behind them in ${L.back.text}. Use the third image only for the fabric's design and colours.`,
  keep: "Keep the two plain beige cushions behind them exactly as they are, in their plain beige fabric. Use the third image only for the fabric's design and colours.",
}[L.back.kind];
const CHANGE = `Change only the cushions inside the two red outlines. At each end of the sofa there are two cushions: a black-and-white printed cushion in front and a plain beige cushion standing behind it, partly hidden by it. Re-cover the two printed cushions in front in the fabric shown in the third image: ${L.print} ${BACK} This is what the client's own photo shows: ${L.back.pairing}. The two front cushions are a matching pair, so both get the print, placed a little differently on each, as on two real cushions cut from the same fabric, and on each the print follows the cushion's own curve, creases and pinched corners.`;
// Read off the client's photo (measured with .stock/room/cushion-light.py): the white of the original
// print is close to pure white and evenly lit across each cushion; the dark ink is lifted a little
// towards the top; the bottom fifth falls into shade; the shadows are slightly warm (R > B). The beige
// cushions behind are brightest at the top and on their outer side and fall into deep, warm brown
// shade (RGB about 100,65,38) behind the printed ones and at the bottom.
const LIGHT =
  `Light the new covers exactly the way the original cushions are lit in this photo (the second image is a close-up of all four as they are now). The light is soft, diffuse room light from the front and a little above. Each printed cushion's face is lit almost evenly: its upper part catches a little more light, so even the darkest colours look slightly lifted there, and its lower part, where the cushion sinks into the seat, falls into soft shade, with a soft, warm contact shadow on the seat beneath it. The original print's white is lit almost to pure white, so the palest parts of the new print are lit just as brightly while every colour keeps its own hue. ${L.backLight} The printed covers are matte with no shine. All shadows are soft and slightly warm. Match the photo's exposure, white balance, contrast, softness and fine grain, so the cushions look photographed in this room at the same moment, not pasted in.`;
const KEEP =
  "Keep exactly the same size, position, outline, tilt and plumpness of all four cushions, their corners, and how each printed cushion overlaps the cushion behind it. Keep everything else in the photo exactly unchanged: the grey sofa with its back cushions, seat cushions and arms, the yellow ottoman with its tray, white flowers, candle and books, the curtains, the window and the wooden blind, the floral wallpaper, the plant, the lamp, the side tables and the rug. Remove the red outlines from the finished photo. Photorealistic, same camera.";
const prompt = `${CHANGE} ${LIGHT} ${KEEP}`;
// --dry: print the prompt and stop, nothing is sent.
if (process.argv.includes("--dry")) {
  console.log(prompt);
  process.exit(0);
}

const exists = (p) => access(p).then(() => true, () => false);
const raw = `${DIR}/raw-${look}.png`;
if (await exists(raw)) {
  if (!process.argv.includes("--again")) throw new Error(`${raw} exists; add --again to request this look once more.`);
  let n = 1;
  while (await exists(`${DIR}/raw-${look}-v${n}.png`)) n++;
  await rename(raw, `${DIR}/raw-${look}-v${n}.png`);
  if (await exists(`${DIR}/usage-${look}.json`)) await rename(`${DIR}/usage-${look}.json`, `${DIR}/usage-${look}-v${n}.json`);
}

const png = async (name) => new Blob([await readFile(`${DIR}/${name}`)], { type: "image/png" });
const form = new FormData();
form.append("model", "gpt-image-2.6-sunburst");
form.append("image[]", await png("request-room.png"), "room.png");
form.append("image[]", await png("request-close-up.png"), "original-cushions-close-up.png");
form.append("image[]", await png(`ref-${look}-print.png`), `print-fabric-${look}.png`);
if (L.back.kind === "fabric") form.append("image[]", await png(`ref-${look}-plain.png`), `back-fabric-${look}.png`);
form.append("markup", await png("request-markup.png"), "markup.png");
form.append("prompt", prompt);
form.append("size", "1280x720");
form.append("quality", quality);
form.append("complexity", complexity);
form.append("output_format", "png");

const started = Date.now();
const res = await fetch("https://api.openai.com/v1/images/edits", { method: "POST", headers: { Authorization: `Bearer ${KEY}` }, body: form });
const body = await res.json();
if (!res.ok || !body.data?.[0]?.b64_json) {
  console.log(look, res.status, JSON.stringify(body.error ?? body).slice(0, 800));
  process.exit(1);
}
await writeFile(raw, Buffer.from(body.data[0].b64_json, "base64"));
// Prices per 1M tokens for gpt-image-2.6-sunburst (developers.openai.com/api/docs/models, Dec 2026).
const u = body.usage ?? {};
const usd = ((u.input_tokens_details?.text_tokens ?? 0) * 5 + (u.input_tokens_details?.image_tokens ?? 0) * 8 + (u.output_tokens ?? 0) * 30) / 1e6;
await writeFile(`${DIR}/usage-${look}.json`, JSON.stringify({ quality, complexity, usd: Number(usd.toFixed(4)), usage: u, prompt }, null, 1));
console.log(look, "ok", `${((Date.now() - started) / 1000).toFixed(0)} s`, quality, complexity, `$${usd.toFixed(4)}`, JSON.stringify(u));
