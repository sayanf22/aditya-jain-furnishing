// Makes the interactive room's wallpaper looks from the client's room photo with OpenAI's image edit
// endpoint: one request, one image, per look (edit-request.mjs). Method and rules: the "room-photo-edits"
// Kiro skill (~/.kiro/skills/room-photo-edits/SKILL.md).
//
//   python scripts/room/request-prep.py wall; python scripts/room/material-refs.py wall
//   node scripts/room/generate-wall.mjs <look> [--quality xhigh|high] [--complexity medium] [--dry] [--again]
//
// The images sent, in order: the whole room photo at 1280x720 (request-room.png), a close-up of the floral
// wallpaper as it is now, the lighting reference (request-close-up.png), and the client's wallpaper, cropped
// flat from its showroom photo (ref-<look>.png, material-refs.py), with a markup layer that outlines the
// wallpaper (request-markup.png). The raw result goes to .stock/room/wall/raw-<look>.png; build-layers.py
// wall takes only the wallpaper from it.
import { edit } from "./edit-request.mjs";

const DIR = ".stock/room/wall";
const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : fallback;
};
const look = process.argv[2];

// The pattern's size on this wall: the crops are about half a metre wide (the rolls and sample pages are
// about 53 cm), and the sofa (about 2.1 m) spans 771 of the photo's 1672 px, so half a metre is about 180 px:
// half a seat cushion's width, a little more than one black-and-white throw cushion (about 160 px, 45 cm), and the
// wall from the skirting (y 634) to the top of the photo is about 3.5 of it, the wall left of the window (548 px) about 3.
// Motif sizes are measured on the client's photos at that scale (.stock/room/samescale.py wall) and stated against the
// throw cushions, as the first marble and tropical requests drew their motifs 2-3x too large from the piece's share alone.
const SCALE =
  "The third image shows a piece of the wallpaper about half a metre wide, a little wider than one of the black-and-white throw cushions on the sofa (each about 45 cm). Draw the pattern at that real size: on this wall the piece in the third image covers about the area of one black-and-white throw cushion, so the wall, from the top of the skirting board to the top of the photo, is about three and a half pieces high, and the wall left of the window about three pieces wide";
// Per look, read off the client's photo (material-refs.py; colours from the crop's mean RGB, checked against
// a neutral in the photo where there is one): design, colours, finish, and the size of the pattern.
const LOOKS = {
  "palms-green": {
    paper:
      "a large-scale palm wallpaper: big, overlapping broad palm leaves in deep, dark bottle green and dark olive green (cool and dark, not a yellow olive), making up about half of the leaves, and long feathery fronds in a muted olive khaki, a greenish khaki like dried olive leaves (green-grey with a little yellow, not tan, caramel, wheat or gold), all drawn with fine cream-white veins and lines of tiny cream dots, on a very dark, cool brown ground, almost black (a neutral dark brown, not reddish, warm or chocolate). The cream veins and dots are slightly raised with a faint pearly sheen, so they catch a little light; the leaves and the ground are matte.",
    size: "each large frond is about as long as that piece is wide, so the whole wall shows about two dozen big fronds, overlapping and pointing in different directions, with the brown ground showing between them",
  },
  "texture-greige": {
    paper:
      "a plain textured wallpaper in a light greige, a soft grey-beige with a faint olive-grey cast (not pink, peach or a warm beige), with a fine woven, linen-like texture of tiny crossing threads, clearly visible soft cloudy mottling of lighter silvery patches and darker greige patches, and small pale silvery flecks that catch a little light; otherwise matte, with no pattern.",
    size: "the crossing threads are tiny and read as a fine linen texture; the cloudy patches are about 5 to 15 cm across, each about a quarter of a black-and-white throw cushion's width, and show clearly over the whole wall, as in the third image",
  },
  // The third request (veins "about 10 cm apart") drew a regular zig-zag lattice the client's onyx does not have.
  "marble-cream": {
    paper:
      "an onyx-like marble-effect wallpaper: a cool, pale grey-white marble (not cream, ivory, beige or pink) with soft, milky white areas and irregular, crumpled-looking drifts of grey-taupe and soft grey veining, with bright white highlights and fine darker grey lines along the veins, and a faint pearly satin sheen. The veining is natural and irregular, like a real slab of onyx: the drifts wander, fork, widen and narrow, and nothing repeats. There is no lattice, no diamonds, zig-zags, chevrons, herringbone or scales, and no regular rows or grid of any kind. The crumpled look is only printed: the wall stays perfectly flat, with no folds, creases or relief.",
    size: "the main darker veins are long and wander upwards at a slant, about 15 to 20 cm apart, so two or three of them cross the width of one black-and-white throw cushion and the wall left of the window shows about eight to ten, with softer crumpled drifts and calmer milky-white areas between them, as in the third image",
  },
  "tropical-sage": {
    paper:
      "a tropical wallpaper: palm trees, fan palms and leafy branches in soft sage green, grey-green and pale olive, with clusters of small golden-ochre blossoms on thin brown stems, painted softly like a watercolour on a pale silver-grey ground (a cool light grey with a pearly sheen, not cream, beige, pink or lilac) with a fine brushed texture. The palms' sage and grey-green leaves, with silvery-white highlights, fill most of the pattern; the blossoms are a muted golden ochre, a soft mustard gold (not orange or amber), in small clusters, fewer than the leaves.",
    size: "the palms are small and dense: each big palm crown is about 25 cm across, half to two-thirds of a black-and-white throw cushion's width, and each fan palm about 10 cm, so the wall left of the window shows about six big palm crowns across its width; the palms overlap, with the sprays of golden blossoms and leafy branches between them and only small gaps of the pale ground, as in the third image",
  },
  "texture-silver": {
    paper:
      "a plain textured wallpaper in a pale silver-grey with a distressed surface like weathered plaster or bark: fine vertical cracks and broken vertical streaks, some of them a brighter metallic silver that glints softly where the light catches it; no pattern or motif.",
    size: "the streaks are small, each a few centimetres long, so they read as a fine, vertical, softly glinting texture over the whole wall",
  },
  // The third request drew thin, sparse trailing vines with small flowers: the client's paper has thick, sculpted
  // branches, dense cone-shaped lilac clusters and full peonies, covering about half of the ground.
  "floral-gold": {
    paper:
      "a floral wallpaper of embossed-looking flowers in pale champagne and light greenish gold (a pale, slightly green-tinged gold, not tan, brown or a warm yellow): thick, sculpted branches about as wide as a finger that fork and curve across the paper, carrying full, densely petalled peonies, narcissus-like lilies, dense cone-shaped clusters of many small lilac blossoms, rose buds, sprays of small leaves and large pointed leaves, all with fine darker lines and soft shading that make them look raised like a carved relief, on a dark charcoal-taupe grey ground with a fine vertical pinstripe texture. The branches are bold and solid, not thin trailing vines. The gold flowers have a soft metallic sheen; the ground is matte.",
    size: "each peony or lily head is about 12 to 15 cm across, about a third of a black-and-white throw cushion's width, each lilac cluster about 15 to 20 cm long, and the thick branches about 2 cm wide; one flowering branch spans about the width of one throw cushion, and the branches overlap so that the flowers, leaves and branches cover about half of the wall, with the dark ground showing between them, as in the third image",
  },
};
// Measured on the client's photo (.stock/room/tones-room.json), as generate-sofa.mjs does: palms came out with
// golden fronds four times (fidelity check, b +8 to +13 on the light fifth).
const TONES = { "palms-green": ["#332D1E", "#554933", "#B9A898"] };
const L = LOOKS[look];
if (!L) throw new Error(`Pick one look: ${Object.keys(LOOKS).join(", ")}`);

const CHANGE = `Change only the wallpaper inside the red outlines: the peach floral wallpaper, every place it shows: the whole wall left and right of the window, the strip of wall above the window between the two curtain panels and around the rod, every gap between the tall plant's leaves and stems on the left, the wall around the lamp's shade and pole and behind the potted plant on the right, and the wall behind the sofa down to the top of the white skirting board. Re-paper it with the client's wallpaper shown in the third image: ${L.paper} ${SCALE}: ${L.size}.${TONES[look] ? ` In this room's light its darkest, middle and lightest colours are about ${TONES[look][0]}, ${TONES[look][1]} and ${TONES[look][2]}, measured on the third image: match them, no yellower or warmer.` : ""} Hang it as real wallpaper: it lies flat on the wall, the pattern runs level and continues unbroken across the whole wall and around everything standing in front of it, as if each object were placed in front of a papered wall, with no sample edges, seams or folds.`;
const FABRIC =
  "The third image is the client's own wallpaper, photographed in the showroom: copy its colours, texture and pattern faithfully, at the size given, so it is recognisably that wallpaper. In the room it takes the room's warm light the same way the original wallpaper does, so its colours warm only as much as the room's light warms everything else: keep their hues and saturation. Add nothing that is not in the third image: no borders, panels or seams, and no motifs or stripes of your own.";
// Read off the original with `python scripts/room/check-look.py wall --profile` (fit2 over the wallpaper):
// light 0.5 per 100 px brighter to the right and 3.2 per 100 px brighter to the top; shade around x 457, y 512
// (low left), glow around x 1151, y 82 (upper right, beside the right curtain); glow/shade R,G,B 1.08, 1.14,
// 1.20 (the shade is warmer); right of the right curtain the wall glows over about 86 px; the lamp's lit
// shade brightens the wall around it.
const LIGHT =
  "Light the new wallpaper exactly the way the floral wallpaper is lit in this photo (the second image is a close-up of the whole wall as it is now). The room light is soft, warm and even. The wall is a little brighter towards the top and towards the window, and a little darker and warmer low down, behind the sofa's ends and behind the plant at the far left. Beside the outer edge of each curtain the wallpaper catches a soft glow of window light that fades out within about a lamp shade's width, strongest on the right. The lit lamp shade throws a faint warm glow onto the wallpaper around it. Keep every soft shadow that falls on the wall exactly where it is: the faint shading right behind the sofa's arms and back, beside the beige cushions' corners, behind the tall plant, its pot and side table, behind the lamp's pole and behind the potted plant and its table, and the slight shade where the wall meets the skirting board. Shadows are soft-edged and warm, never black. Match the photo's exposure, warm white balance, contrast, softness and fine grain, so the wallpaper looks photographed in this room at the same moment, not pasted in.";
const KEEP =
  "Keep exactly the same wall and everything in front of it, each with its outline exactly where it is: the black curtain rod with its rings and finials, both curtain panels, the window frame, the wooden blind, the glass and the garden view, the white sill, the white skirting board, the grey sofa with its four throw cushions, the tall plant with every leaf and stem, its pot and the wooden side table under it, the floor lamp with its white shade and black pole, the right wooden side table with the potted plant in its orange pot, the yellow ottoman with its tray, vase, white flowers, candle and books, the rug and the wooden floor. Do not move, resize or redraw anything in front of the wall: the lamp and its shade, the potted plant and its pot, both side tables, the tall plant, the curtains and the rod stay exactly where they are in the first image, to the pixel, with the new wallpaper meeting their edges. Remove the red outlines from the finished photo. Photorealistic, same camera.";
const prompt = `${CHANGE} ${FABRIC} ${LIGHT} ${KEEP}`;

await edit({
  dir: DIR,
  look,
  images: [
    { file: `${DIR}/request-room.png`, name: "room.png" },
    { file: `${DIR}/request-close-up.png`, name: "original-wallpaper-close-up.png" },
    { file: `${DIR}/ref-${look}.png`, name: `wallpaper-${look}.png` },
  ],
  markup: { file: `${DIR}/request-markup.png`, name: "markup.png" },
  prompt,
  quality: arg("quality", "xhigh"),
  complexity: arg("complexity", "medium"),
  dry: process.argv.includes("--dry"),
  again: process.argv.includes("--again"),
});
