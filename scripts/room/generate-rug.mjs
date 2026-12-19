// Makes the interactive room's rug looks from the client's room photo with OpenAI's image edit endpoint:
// one request, one image, per look (edit-request.mjs). Method and rules: the "room-photo-edits" Kiro skill
// (~/.kiro/skills/room-photo-edits/SKILL.md).
//
//   python scripts/room/rug-flat.py; python scripts/room/request-prep.py rug; python scripts/room/material-refs.py rug
//   node scripts/room/generate-rug.mjs <look> [--quality xhigh|high] [--complexity medium] [--dry] [--again]
//
// The images sent, in order: the whole room photo at 1280x720 (request-room.png), a close-up of the grey and
// ivory rug as it is now, the lighting reference (request-close-up.png), and the client's rug, seen from
// straight above (rug-flat.py) and cropped inside its edge (ref-<look>.png, material-refs.py), with a markup
// layer that outlines the rug around the ottoman (request-markup.png). The raw result goes to
// .stock/room/rug/raw-<look>.png; build-layers.py rug takes only the rug from it.
import { edit } from "./edit-request.mjs";

const DIR = ".stock/room/rug";
const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : fallback;
};
const look = process.argv[2];

// The design's size on this rug. The client's rugs are about 2.05 showroom floor tiles wide and 1.4 times as
// long (rug-flat.py), about 1.2 x 1.7 m with 60 cm tiles. The room's rug is 1180 px wide at its back edge, where
// the sofa (about 2.1 m) is 771 px, so about 3.2 m; at the ottoman's depth it is four times the ottoman's 380 px,
// so the ottoman is about 80 cm across, two-thirds of the client's rug's width.
const SCALE =
  "The third image shows the client's rug, about 1.2 metres wide, seen from straight above; the ottoman in this room is about two-thirds of that width. The rug in this room is much larger, about 3.2 metres wide: four times the ottoman's width. So the design keeps its own real size and continues across the larger rug, the way the same design is made in a larger size, with the third image's top edge towards the sofa";
// Per look, read off the client's photo (material-refs.py; colours from the crop's mean RGB and its main
// colours, checked against the floor tile beside the rug): design, colours, pile and sheen, and motif size.
const LOOKS = {
  "floral-charcoal": {
    design:
      "a large floral design: big, loosely painted peonies and open flowers with long leaves in white, pale silver grey, mid grey and soft greige, with a few dark grey-brown flower centres, crowded over a deep charcoal ground that shows between the leaves.",
    pile: "It has a short, dense cut pile: the pale petals have a soft, silky sheen, the charcoal ground is matte, and thin carved grooves outline some of the petals.",
    size: "each large flower is about a third of the client's rug's width, about half the ottoman's width, so about eight large flowers cross this rug from left to right, with leaves and smaller buds between them",
  },
  "plush-plum": {
    design:
      "a plain rug in a muted dusky plum (a soft grey-purple), with no pattern.",
    pile: "It has a long, very soft, dense plush pile, like faux fur, about three centimetres high, with a silky sheen: the pile lies in slightly different directions, so it shows soft, lighter and darker patches and gentle streaks where the light catches it, and its edges are soft and rounded where the pile rolls over them.",
    size: "it is plain, so only the soft patches of the pile show, each about the size of a seat cushion or smaller",
  },
  "lines-copper": {
    design:
      "a pale grey and off-white ground with soft, distressed streaks and patches in darker grey that run from the back edge towards the front, crossed by a network of narrow, straight, warm taupe-brown lines that meet in star-like points and make large triangles, diamonds and chevrons.",
    pile: "It has a low, dense, flat pile with a fine woven look and a soft sheen on the pale ground; the brown lines are a little raised and matte.",
    size: "the lines are narrow, about a centimetre and a half, and their star-like meeting points are about half the client's rug's width apart, about two-thirds of the ottoman's width, so this rug shows about six of them from left to right, joined by long straight lines",
  },
  "blocks-brown": {
    design:
      "rows of irregular blocks in chocolate brown, taupe, beige, cream, mid grey and near-black charcoal, each block mottled and distressed with lighter and darker patches, every block outlined by a thin black line, and the blocks meeting in jagged, torn-looking edges.",
    pile: "It has a short, silky pile with a soft shine that shifts across the mottled colours.",
    size: "the rows run straight across the rug from left to right, parallel to the sofa; each row is about a quarter of the ottoman's width deep (some a little narrower, some wider), and each block is half to one ottoman width long, so a row holds five to eight blocks across this rug",
  },
  "stones-blue": {
    design:
      "a mosaic of irregular, rounded stone shapes in denim blue, slate blue-grey, mid grey, pale silver grey and charcoal grey, every stone separated from the next by a raised ivory-white line about two and a half centimetres wide.",
    pile: "It has a dense, medium-height, nubby frieze pile, each colour flecked with lighter and darker yarns; the ivory lines stand a little higher than the stones, like soft rounded ridges.",
    // Measured on the flattened IMG_6575 (19 Dec 2026): the stones are 25-40 cm across, about 32 cm typically,
    // three to four of them across the client's 1.2 m rug. The first request drew them about 64 cm (five across
    // this rug's front edge), so the size is given against several things in the room.
    size: "the stones are small: each is about 30 centimetres across (25 to 40), only about two-fifths of the ottoman's width and a quarter of the client's rug's width, exactly as many per metre as in the third image. So this much larger rug holds many more stones than the third image: about ten stones side by side along its front edge, three or four between the rug's left edge and the ottoman and as many between the ottoman and the right edge, and two or three stones across under the ottoman's width. The ivory lines stay narrow, about a thirtieth of the ottoman's width. Do not enlarge the stones to fill the bigger rug",
  },
  "streaks-grey": {
    design:
      "long, narrow, brushstroke-like streaks in white and pale silver over a ground of mid and dark grey, with faint touches of rust brown and blue-grey in the ground, the streaks running diagonally and broken into dashes in places.",
    pile: "It has a high-low pile: the white streaks are raised, shaggier and silky, catching the light, and the grey ground is a lower, flatter pile with a fine ribbed texture.",
    size: "each streak is a few centimetres to a hand wide and up to about the ottoman's width long, so the rug holds hundreds of them; they run from the back left towards the front right, as in the third image",
  },
};
const L = LOOKS[look];
if (!L) throw new Error(`Pick one look: ${Object.keys(LOOKS).join(", ")}`);

const CHANGE = `Change only the rug inside the red outline: the large grey and ivory geometric rug lying on the wooden floor in front of the sofa, every part of it that shows around the yellow ottoman, from its back edge under the sofa and the side tables to its front edge. Replace its design with the client's rug shown in the third image: ${L.design} ${L.pile} ${SCALE}: ${L.size}. Lay it as a real rug lying flat on the floor: the design is drawn in the room's perspective, larger and clearer at the front edge and smaller and more foreshortened towards the back edge, it runs on unbroken under the ottoman, and the rug's surface shows its pile at that height and sheen, finer towards the back. The rug keeps its narrow bound edge along all four sides and has no fringe, tassels or border that is not in the third image.`;
const FABRIC =
  "The third image is the client's own rug, photographed in the showroom: copy its colours, design, pile and sheen faithfully, at the size given, so it is recognisably that rug. In the room it takes the room's warm light the same way the original rug does (its ivory reads warm cream here), so its colours warm only as much as the original rug's did.";
// Read off the original with `python scripts/room/check-look.py rug geometric-grey --profile` (fit2 over the rug)
// and a blur-12 light map of the rug: light 8.8 per 100 px brighter towards the front (the bottom), 0.3 per 100 px
// to the right; glow/shade R,G,B 1.25, 1.27, 1.29 (the shade is warmer); dark along the back edge under the sofa
// (y 676-700, x 480-1200), in a ring round the ottoman's base (widest at its front, y 840-875, and its left side,
// x 625-650) and at the side tables' legs; the rest even.
const LIGHT =
  "Light the new rug exactly the way the grey and ivory rug is lit in this photo (the second image is a close-up of the rug as it is now). The light is soft, warm and even, from the front and above, with no hard highlights. The rug is a little darker towards the back, where the sofa's soft shadow lies along its back edge, darkest between the sofa's legs and under the sofa, and a little brighter towards the front. The yellow ottoman stands on the rug and casts a soft, dark contact shadow on it all round its base, deepest and widest just in front of the ottoman and on its left, fading out within a few centimetres; keep that shadow exactly where it is and as dark, now falling on the new rug. The side tables' and the sofa's legs keep their small soft shadows where they meet the rug. The rug's front edge shows its thickness: a thin, slightly lighter top rim and a narrow soft shadow on the floor just below it. The pile catches the light softly on its tips and is darker in its grooves and between tufts. The shadows are warm and brownish, the lit parts a little more neutral, as in the photo. Match the photo's exposure, warm white balance, contrast, softness and fine grain, so the rug looks photographed in this room at the same moment, not pasted in.";
const KEEP =
  "Keep exactly the same outline of the rug: the same back edge under the sofa and the side tables, the same straight left, right and front edges, and the same four corners, with nothing added outside them and no fringe. Keep everything else in the photo exactly unchanged: the yellow ottoman with its tray, the vase of white flowers, the candle and the books; the grey sofa with its four throw cushions and its short wooden legs; the two wooden side tables and their legs, the tall plant and its pot, the floor lamp and the potted plant; the curtains, the window and the wooden blind, the floral wallpaper, the white skirting board and the wooden floor with its boards, grain and reflections around the rug. Remove the red outline from the finished photo. Photorealistic, same camera.";
const prompt = `${CHANGE} ${FABRIC} ${LIGHT} ${KEEP}`;

await edit({
  dir: DIR,
  look,
  images: [
    { file: `${DIR}/request-room.png`, name: "room.png" },
    { file: `${DIR}/request-close-up.png`, name: "original-rug-close-up.png" },
    { file: `${DIR}/ref-${look}.png`, name: `rug-${look}.png` },
  ],
  markup: { file: `${DIR}/request-markup.png`, name: "markup.png" },
  prompt,
  quality: arg("quality", "xhigh"),
  complexity: arg("complexity", "medium"),
  dry: process.argv.includes("--dry"),
  again: process.argv.includes("--again"),
});
