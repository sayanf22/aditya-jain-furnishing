// Makes the interactive room's sofa looks from the client's room photo with OpenAI's image edit endpoint:
// one request, one image, per look (edit-request.mjs). Method and rules: the "room-photo-edits" Kiro skill
// (~/.kiro/skills/room-photo-edits/SKILL.md).
//
//   python scripts/room/request-prep.py sofa; python scripts/room/material-refs.py sofa
//   node scripts/room/generate-sofa.mjs <look> [--quality xhigh|high] [--complexity medium] [--dry] [--again]
//
// The images sent, in order: the sofa part of the room photo, enlarged to 1280x720 (request-room.png), a
// close-up of the grey sofa as it is now, the lighting reference (request-close-up.png), and the client's
// fabric, cropped flat from its showroom photo (ref-<look>.png, material-refs.py), with a markup layer that
// outlines the upholstery, leaving out the throw cushions and the vase (request-markup.png). The raw result
// goes to .stock/room/sofa/raw-<look>.png; build-layers.py sofa takes only the upholstery from it.
import { edit } from "./edit-request.mjs";

const DIR = ".stock/room/sofa";
const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : fallback;
};
const look = process.argv[2];

// Per look, read off the client's photo (material-refs.py; colours from the crop's mean RGB, checked against a
// neutral in the photo where there is one): the fabric, its finish, and its size on this sofa. Each seat cushion
// is about 320 of the photo's 1672 px (the sofa, about 2.1 m, spans 771 px), so about 87 cm; the crops are
// about 26-53 cm of fabric.
const LOOKS = {
  "boucle-beige": {
    fabric:
      "a thick, soft boucle in a light greige: dense, curly looped yarn in pale stone, oatmeal and soft grey-beige, with small mid taupe-grey shadows between the loops, giving a nubby, pebbled surface. Its colour is a muted grey-beige (greige), not a sand, camel, khaki or yellow beige. It is matte, with no sheen.",
    size: "The third image shows a piece about two-fifths of one seat cushion's width, so the loops are small, each about a centimetre: on the sofa they read as an even, nubby, pebbled texture",
  },
  "boucle-grey": {
    fabric:
      "a thick, soft boucle in mid grey: dense, curly looped yarn in a salt-and-pepper mix of pale grey, white and charcoal loops, giving a nubby, pebbled surface. It is matte, with no sheen.",
    size: "The third image shows a piece about two-fifths of one seat cushion's width, so the loops are small, each about a centimetre: on the sofa they read as an even, nubby, salt-and-pepper texture",
  },
  "chenille-green": {
    fabric:
      "a soft chenille in a muted sage green, a soft grey-green (not olive or moss): a short, dense, velvety pile with a soft brushed surface that shows faintly lighter and darker where the pile changes direction, and a gentle sheen where light grazes it.",
    size: "The third image shows a piece about two-fifths of one seat cushion's width; the fabric is plain, so on the sofa it reads as a smooth, soft, even grey-green with gentle shading in the pile",
  },
  "chenille-leaf": {
    fabric:
      "a woven chenille jacquard: small leaves on thin branching stems in pale greige chenille, raised a little, on a dark, greyish taupe-brown ground (a muted grey-brown, not a red or chocolate brown), the leaves densely packed in an all-over trailing pattern. The leaves have a soft pile with a faint sheen; the ground is matte.",
    size: "The third image shows a piece about two-fifths of one seat cushion's width, so the leaves are small, each about the size of a thumb tip: about thirty leaves across each seat cushion",
  },
  "jacquard-red": {
    fabric:
      "a woven tapestry jacquard on a light ivory-cream ground (a pale, almost neutral cream, not peach, pink or yellow): a diagonal trellis of narrow deep brick-red and rust-red bands, with large Jacobean flowers and leaves in deep brick red, rust red, olive green and sage inside each diamond, and dark green-brown and red medallions where the bands cross. The reds are strong and red, as in the third image, not orange, brown or faded. It is a firm woven fabric with a fine visible weave and a slight sheen on the cream ground.",
    size: "The third image shows a piece about two-fifths of one seat cushion's width, holding about one and a half trellis diamonds across, so each seat cushion shows about four diamonds across and the back cushions and arms show the trellis at the same size",
  },
  "jacquard-paisley": {
    fabric:
      "a woven damask jacquard: a large ogee design, rows of big onion-shaped ogee medallions outlined by bold, curling dark scrolls, each medallion holding a central fan-shaped palmette and filled with fine lacy ornament, with paisleys and small flowers in the spaces between them, all in dark taupe-brown lines (a dark greyish coffee brown) on a pale, silvery greige-cream ground (a soft off-white grey-beige with a faint silvery sheen, not yellow, tan, gold, olive or khaki) that is filled with finer brown and pale silver-cream patterns. The pale yarns have a soft silvery sheen; the brown ones are matte. Keep the ogee medallion structure of the third image; do not turn it into a simple scattered paisley.",
    size: "The third image shows a piece about three-fifths of one seat cushion's width, holding about two ogee medallions across; so each medallion is about 26 cm wide, a little more than half of a black-and-white throw cushion's width and about a third of a seat cushion's width: each seat cushion shows about three medallions across, and the back cushions and arms show them at the same size",
  },
  "jute-beige": {
    fabric:
      "a flat, firm, jute-look woven upholstery fabric in a light stone grey-beige (a pale greige like natural undyed linen, grey rather than yellow; not sand, wheat, straw or khaki): a fine basket-like weave of pale grey-beige threads with flecks of darker grey and taupe threads, dry, matte and slightly rough.",
    size: "The third image shows a piece about two-fifths of one seat cushion's width, so the weave is fine: on the sofa it reads as a small, even, flecked woven texture",
  },
  // "Coarse", "thick threads" and "chunky" drew the weave about twice the client's size (.stock/room/samescale.py sofa).
  "jute-taupe": {
    fabric:
      "a jute-look basket weave in a greyish taupe (a soft grey-brown with a faint mauve cast, not golden or yellow): a fine, tight, close basket weave of light grey-beige and darker brown-grey threads, even and dense with no open holes, dry, matte and slightly rough.",
    size: "The third image shows a piece about two-fifths of one seat cushion's width, with about ninety tiny woven cells across it, each about 4 mm: on the sofa the weave is fine, a small, even, pebbly heathered texture in which single cells are barely visible, never a chunky, open or coarse weave",
  },
  "linen-cream": {
    fabric:
      "a plain natural linen in a very pale, cool off-white (a light grey-white like unbleached paper, almost neutral, not cream, beige or yellow): a fine, flat weave with irregular slubs, thicker and thinner threads in off-white and pale oatmeal, dry and matte.",
    size: "The third image shows a piece about a sixth of one seat cushion's width, so the slubs are fine: on the sofa they read as a soft, natural linen texture",
  },
  "print-chevron": {
    fabric:
      "a soft, brushed printed fabric with a velvety, faintly mottled surface, printed with rows of tall pointed arches stacked like flames, in bold, high-contrast bands: a crisp, clean white arch (almost pure white), then dark chocolate brown, mocha and sand beige, repeating, with the white arches standing out clearly against the browns as in the third image. It is matte with a soft, slightly lighter sheen where light grazes the brushed surface.",
    size: "The third image shows a piece about two-fifths of one seat cushion's width, holding about two arches across, so each seat cushion shows about five arches across; the arches point up on the back cushions, the arms and the base",
  },
  "print-paisley": {
    fabric:
      "a printed cotton with a patchwork design: a large paisley filled with flowers, bands of small chevron leaves, little lattice and diamond patterns and floral borders, in chocolate brown, charcoal grey, olive khaki, pale sand and soft blush pink on off-white, the print slightly faded and distressed. It is matte.",
    size: "The third image shows a piece about two-fifths of one seat cushion's width; the large paisley is about a third of a seat cushion's width, so each seat cushion shows two or three of the patchwork blocks across",
  },
  "suede-floral": {
    fabric:
      "a soft, matte microsuede with a fine brushed surface, printed with large, sketchy, line-drawn palm trees and spiky flower heads in mid charcoal grey on a pale grey-white ground.",
    size: "The third image shows a piece about half of one seat cushion's width; each large flower head is about a quarter of a seat cushion's width, so each seat cushion shows about four across",
  },
  "tweed-pink": {
    fabric:
      "a soft, plain heathered tweed weave in dusty rose pink, a cool mauve-rose (not salmon, coral or peach): fine flecks of lighter pink and deeper rose threads give a gentle melange look. It is matte.",
    size: "The third image shows a piece about two-fifths of one seat cushion's width, so the flecks are fine: on the sofa they read as a soft, even heathered pink",
  },
  "tweed-sage": {
    fabric:
      "a soft, plain heathered tweed weave in sage green: fine flecks of lighter and deeper olive-green threads give a gentle melange look. It is matte.",
    size: "The third image shows a piece about two-fifths of one seat cushion's width, so the flecks are fine: on the sofa they read as a soft, even heathered sage green",
  },
  "velvet-rust": {
    fabric:
      "a dusty rosewood velvet, a muted red-brown with a soft rose cast (like an old brick rose, not orange, terracotta or copper), with the short, dense pile of real velvet: where the light grazes it the pile shows a lighter, softer sheen, and in the shaded parts and creases it is deeper and richer.",
    size: "The third image shows a piece about a third of one seat cushion's width; the velvet is plain",
  },
  "velvet-grey": {
    fabric:
      "a warm silver-grey velvet with the short, dense pile of real velvet and a faintly mottled surface: where the light grazes it the pile shows a pale silvery sheen, and in the shaded parts and creases it is a deeper grey.",
    size: "The third image shows a piece about a third of one seat cushion's width; the velvet is plain",
  },
};
// Measured on the client's photo (.stock/room/tones-room.json): the reference under the room's warm cast at the
// sofa's exposure, the medians of its darkest, middle and lightest fifths. Given for the looks whose first
// requests came out yellower than the client's fabric (fidelity check, b +5 to +8).
const TONES = {
  "jacquard-paisley": ["#4D3A29", "#A3907E", "#D1C3B3"],
  "print-chevron": ["#6E5541", "#A48870", "#D3CAC0"],
  "print-paisley": ["#594439", "#AE9A87", "#D1C3B8"],
  "jute-taupe": ["#4B3C31", "#927D6D", "#CCB8A8"],
};
const L = LOOKS[look];
if (!L) throw new Error(`Pick one look: ${Object.keys(LOOKS).join(", ")}`);

const CHANGE = `Change only the grey sofa inside the red outlines: its two back cushions, its two seat cushions, both arms and the base. Re-upholster all of it in the client's fabric shown in the third image: ${L.fabric} ${L.size}.${TONES[look] ? ` In this room's light its darkest, middle and lightest colours are about ${TONES[look][0]}, ${TONES[look][1]} and ${TONES[look][2]}, measured on the third image: match them, no yellower or warmer.` : ""} Upholster it as a real upholsterer would: the fabric is cut to each cushion, arm and base panel, runs straight and level, continues over each cushion's front and over each arm's top and front, and follows every cushion's curve, crease and seam; the gap between the two back cushions and the gap between the two seat cushions stay exactly where they are. The four throw cushions, the two black-and-white printed ones and the two plain beige ones behind them, stay exactly as they are, and the shadows they cast on the back and seat cushions stay where they are. The short wooden legs stay as they are.`;
const FABRIC =
  "The third image is the client's own fabric, photographed flat in the showroom: copy its colour, texture and pattern faithfully, at the size given, so it is recognisably that fabric. In the room it takes the room's warm light the same way the grey sofa does, so its colour warms only as much as the grey sofa's did: keep its hue and saturation, not redder, yellower or richer. Add nothing that is not in the third image: no piping, welts, trims or fringes, and no motifs, stripes or borders of your own.";
// Read off the original with `python scripts/room/check-look.py sofa --profile` (blur 16 over the upholstery):
// light 22.4 per 100 px brighter towards the top (the back cushions) and 1.2 per 100 px towards the right; shade
// around x 717, y 631 (the base's front, left of the ottoman), glow around x 833, y 498 (the back cushions under
// the window); glow/shade R,G,B 1.55, 1.62, 1.61 (the shade is warmer); back row brightest at x 960, darkest at
// x 1130 by the right arm; lower row brightest at x 841, darkest at x 450 (the left arm's front).
const LIGHT =
  "Light the new upholstery exactly the way the grey sofa is lit in this photo (the second image is a close-up of the sofa as it is now). The light is soft, warm room light from the front and above, with daylight from the window behind the middle of the sofa. The back cushions are the brightest part: their tops catch a soft pale rim of light, brightest in the middle under the window and fading towards the arms, and their faces darken gently lower down where they meet the seat. The seat cushions' tops are lit softly, with a soft highlight along their front edges, and their front faces and the base below fall into soft, warm shade, darkest at the far left and on the front of each arm. The arms are lit on top and on their inner sides and darker on their fronts. Keep the soft shadows the throw cushions cast onto the back and seat cushions, the dark shadow lines between the cushions and under each seat cushion's front edge, and the shade low on the base behind the ottoman. The shadows are warm and brownish, the lit parts a little more neutral, as in the photo. Match the photo's exposure, warm white balance, contrast, softness and fine grain, so the sofa looks photographed in this room at the same moment, not pasted in.";
const KEEP =
  "Keep exactly the same size, position, outline and shape of the sofa: the same back cushions, seat cushions, arms and base, the same plumpness, creases, seams and gaps, and the same four short wooden legs. Keep everything else in the photo exactly unchanged: the four throw cushions (two black-and-white printed ones in front of two plain beige ones), the yellow ottoman with its tray, the vase of white flowers, the candle and the books, the curtains, the window and the wooden blind, the floral wallpaper, the plant on the left, the lamp and the potted plant on the right, the side tables and the rug. Remove the red outlines from the finished photo. Photorealistic, same camera.";
const prompt = `${CHANGE} ${FABRIC} ${LIGHT} ${KEEP}`;

await edit({
  dir: DIR,
  look,
  images: [
    { file: `${DIR}/request-room.png`, name: "room.png" },
    { file: `${DIR}/request-close-up.png`, name: "original-sofa-close-up.png" },
    { file: `${DIR}/ref-${look}.png`, name: `sofa-fabric-${look}.png` },
  ],
  markup: { file: `${DIR}/request-markup.png`, name: "markup.png" },
  prompt,
  quality: arg("quality", "xhigh"),
  complexity: arg("complexity", "medium"),
  dry: process.argv.includes("--dry"),
  again: process.argv.includes("--again"),
});
