// Makes the interactive room's ottoman looks from the client's room photo with OpenAI's image edit endpoint:
// one request, one image, per look (edit-request.mjs). Method and rules: the "room-photo-edits" Kiro skill
// (~/.kiro/skills/room-photo-edits/SKILL.md).
//
//   python scripts/room/request-prep.py ottoman; python scripts/room/material-refs.py ottoman
//   node scripts/room/generate-ottoman.mjs <look> [--quality xhigh|high] [--complexity medium] [--dry] [--again]
//
// The images sent, in order: the ottoman part of the room photo, enlarged 2.22x to 1280x720 (request-room.png),
// a close-up of the mustard ottoman as it is now, the lighting reference (request-close-up.png), and the client's
// table fabric, cropped from its showroom photo (ref-<look>.png, material-refs.py), with a markup layer that
// outlines the upholstered top and side, leaving out the tray and everything on it (request-markup.png). The raw
// result goes to .stock/room/ottoman/raw-<look>.png; build-layers.py ottoman takes only the upholstery from it.
import { edit } from "./edit-request.mjs";

const DIR = ".stock/room/ottoman";
const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : fallback;
};
const look = process.argv[2];

// Per look, read off the client's photo (material-refs.py; colours from the crop's mean RGB, checked against a
// neutral in the photo where there is one): the fabric, its finish, and its size on this ottoman. The ottoman is
// about 380 of the photo's 1672 px across (the sofa, about 2.1 m, spans 771 px), so about a metre, and its side
// about 122 px, a third of a metre, tall; the sample-book crops are about 36-52 cm of fabric.
const VELVET_FOLDS =
  "The third image shows the velvet draped in loose folds only to show its pile and sheen: on the ottoman it is smooth and taut, with no folds or creases, and the velvet is plain";
const LOOKS = {
  "jute-rose": {
    fabric:
      "a woven jute-look upholstery fabric in dusty rose: a small, even basket weave of rose-pink and pale cream flecked threads with darker brown-rose threads between them, dry, matte and slightly rough.",
    size: "The third image shows a piece about one and a half times as tall as the ottoman's side, so each woven cell is about half a centimetre: on the ottoman the weave reads as a fine, even, flecked rose texture",
  },
  "jute-olive": {
    fabric:
      "a coarse, jute-look basket weave in grey-green: chunky interlaced threads in pale sage grey with darker charcoal-green shadows between them, giving a pebbly, nubby woven texture, dry, matte and rough.",
    size: "The third image shows a piece about one and a half times as tall as the ottoman's side, so each woven cell is under a centimetre: on the ottoman the chunky weave is just visible as an even, nubby grey-green texture",
  },
  "weave-brown": {
    fabric:
      "a soft, brushed woven upholstery fabric in warm light brown: a fine diagonal weave with a gently mottled surface of sand-beige and darker brown flecks, matte, with a faint soft sheen where light grazes it.",
    size: "The third image shows a piece about as tall as the ottoman's side, so the diagonal weave is fine: on the ottoman it reads as a soft, even, mottled brown",
  },
  "print-blue": {
    fabric:
      "a printed upholstery fabric with a large abstract design of overlapping brush-stroke blocks in denim blue and deep navy, with patches of soft peach-copper and cream, crossed by fine dry-brush streaks and hatching in vertical and horizontal lines. It is a smooth, matte, tightly woven fabric.",
    size: "The third image shows a piece about one and a half times as tall as the ottoman's side; each brush-stroke block is about half to two-thirds of the side's height, so the side shows one or two blocks from the top's edge down to the base and about eight to ten blocks around its visible front, and the top shows the same blocks at the same size",
  },
  "suede-blue": {
    fabric:
      "a soft, matte brushed suede in slate blue-grey with a fine two-tone speckle all over, exactly as in the third image: small irregular flecks of paler blue-grey on a darker slate ground, densely and evenly spread, with a faint broader mottle and no visible weave. The speckle stays visible on the ottoman as a fine flecked texture; the surface is not plain or smooth (the first version came out plain).",
    size: "The third image shows a piece about as tall as the ottoman's side, so each fleck is about half a centimetre: on the ottoman about sixty flecks fit from the piped edge down to the base band",
  },
  "houndstooth-grey": {
    fabric:
      "a soft, brushed houndstooth fabric in mid charcoal grey and off-white: the classic broken-check pattern with a fuzzy, felted surface, matte.",
    size: "The checks are small, the same size relative to the ottoman as in the third image: it shows a piece about one and a third times as tall as the ottoman's side with about seventeen rows of checks, so the side shows about thirteen rows of checks from the top's piped edge down to the base band (each check about 2.5 cm, a thirteenth of the side's height) and about forty checks across its visible front, a fine pattern, not a bold one (the first version had only eight rows, far too large); the checks run level around the side, follow its curve and get narrower towards the left and right ends as the side turns away, and the top shows the same checks at the same size",
  },
  "tweed-wine": {
    fabric:
      "a soft, plain heathered tweed weave in wine red: a fine melange of raspberry-red and deeper burgundy threads with faint lighter flecks, matte.",
    size: "The third image shows a piece about one and a half times as tall as the ottoman's side, so the flecks are fine: on the ottoman they read as a soft, even heathered wine red",
  },
  "velvet-red": {
    fabric:
      "a rich deep red velvet, a dark crimson, with the short, dense pile of real velvet: where light grazes it the pile shows a brighter red sheen, and in the shaded parts it is a deep, dark red. The pile is smooth and even all over, like the third image: no ribs, cords, wales, stripes or fine vertical lines anywhere on the top or the side (the first version came out as fine vertical needlecord).",
    size: VELVET_FOLDS,
  },
  "velvet-olive": {
    fabric:
      "a soft khaki velvet, a muted olive-brown khaki, with a short, dense, faintly mottled pile: where light grazes it the pile shows a paler, soft sheen, and in the shade it is a deeper khaki brown.",
    size: "The third image shows a strip of the velvet about as wide as the ottoman's side is tall; the velvet is plain",
  },
  // v4 (this prompt) is on the page. Against Velvet (2)'s own pixels at the same brightness, after the room's
  // cast (side, top): v1 "a warm camel velvet, a golden sand brown ... in the shade a deeper caramel" b +10-15, +4;
  // v2 "a light camel velvet, the soft beige camel of milky tea ..." b +2, -10 (greige, pinkish top);
  // v3 "a golden camel velvet ... not grey or greige ..." b +10, about -3; v4 b +10, -5, the closest golden beige by eye.
  "velvet-camel": {
    fabric:
      "a golden beige camel velvet, the colour of the third image, with the short, dense pile of real velvet and a faintly mottled surface: the lit top is a soft golden champagne beige with a silky sheen (warm and golden, not grey, greige or pinkish), and the side in the shade is the same golden beige, darker but no more saturated, a muted mid camel, never orange, caramel or tan.",
    size: VELVET_FOLDS,
  },
};
const L = LOOKS[look];
if (!L) throw new Error(`Pick one look: ${Object.keys(LOOKS).join(", ")}`);

const CHANGE = `Change only the round mustard-yellow ottoman inside the red outlines: its upholstered top around the tray, the piped edge round the top, and its round side down to the dark base band. Re-cover all of it in the client's fabric shown in the third image: ${L.fabric} ${L.size}. Upholster it as a real upholsterer would: one piece on the top and one long strip round the side, running straight and level round the curve and following the ottoman's gentle roundness, with the piped edge covered in the same fabric. No mustard yellow and none of the old raised yellow texture remain anywhere on the ottoman. The copper tray and everything on it, the white vase with the white flowers, the glass candle holder with its lit candle and the two books, stay exactly as they are, and so do the dark base band at the bottom and the ottoman's soft contact shadow on the rug.`;
const FABRIC =
  "The third image is the client's own fabric, photographed in the showroom: copy its colour, texture and pattern faithfully, at the size given, so it is recognisably that fabric. In the room it takes the room's warm light the same way the grey sofa and the white vase do, so its colour warms only a little.";
// Read off the original with `python scripts/room/check-look.py ottoman mustard --profile` (a quadratic fit over the
// top and side, so the old texture does not count): light 45.1 per 100 px brighter towards the top (the top faces
// the light) and 8.8 per 100 px towards the right; shade around x 751, y 824 (the side's lower left, in front),
// glow around x 877, y 708 (the top's front edge, right of the middle); glow/shade R,G,B 1.28, 1.61, 8.48 (the
// shade is a deeper, more saturated colour); along the side (blur 16, x 650-1020) darkest at x 715, brightest at
// the right end, x 1019, with a glow about 120 px wide there and none at the left end.
const LIGHT =
  "Light the new fabric exactly the way the mustard ottoman is lit in this photo (the second image is a close-up of the ottoman as it is now). The light is soft, warm room light from above and a little from the right, with daylight from the window behind the sofa. The top around the tray is the brightest part, evenly lit, with a soft highlight along its piped front edge. The side is lit more softly: brightest at the right end, where a soft glow covers about the right third, and darkest on the lower left of the front; it darkens gently from the piped edge down to the base. Keep the thin soft shadow line just under the top's piped edge, the soft shadow round the tray's rim on the top, the dark base band, and the ottoman's soft contact shadow on the rug. The shadows are warm and a little deeper in colour, the lit parts a little more neutral, as in the photo. Match the photo's exposure, warm white balance, contrast, softness and fine grain, so the ottoman looks photographed in this room at the same moment, not pasted in.";
const KEEP =
  "Keep exactly the same size, position, outline and shape of the ottoman: the same round top, the same piped edge, the same height and curve of the side, and the same dark base band. Keep everything else in the photo exactly unchanged: the copper tray, the white vase and its white flowers, the glass candle holder and its candle, the two books, the grey sofa and the throw cushions behind, and the grey-and-white patterned rug with the ottoman's soft contact shadow on it. Remove the red outlines from the finished photo. Photorealistic, same camera.";
const prompt = `${CHANGE} ${FABRIC} ${LIGHT} ${KEEP}`;

await edit({
  dir: DIR,
  look,
  images: [
    { file: `${DIR}/request-room.png`, name: "room.png" },
    { file: `${DIR}/request-close-up.png`, name: "original-ottoman-close-up.png" },
    { file: `${DIR}/ref-${look}.png`, name: `ottoman-fabric-${look}.png` },
  ],
  markup: { file: `${DIR}/request-markup.png`, name: "markup.png" },
  prompt,
  quality: arg("quality", "xhigh"),
  complexity: arg("complexity", "medium"),
  dry: process.argv.includes("--dry"),
  again: process.argv.includes("--again"),
});
