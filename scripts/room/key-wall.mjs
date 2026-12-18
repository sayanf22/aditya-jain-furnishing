// A helper image for the room's depth stack (scripts/room/stack.py), not a look: the room photo with only
// the floral wallpaper repainted flat magenta. The plant and the pot plant stand in front of a wallpaper
// printed with leaves, so stack.py seeds their GrabCut from where this image is magenta (GrabCut itself
// still runs on the photo, so the edges follow the photo). One request, quality high.
//
//   node scripts/room/key-wall.mjs [--dry] [--again]   -> .stock/room/stack/raw-key-wall.png, usage-key-wall.json
import sharp from "sharp";
import { edit } from "./edit-request.mjs";

const SRC = "intaractive_home/image.png";
const prompt =
  "Repaint ONLY the floral wallpaper, every place it shows: the whole wall left and right of the window, the strip of wall above the window between the two curtain panels, every gap between the tall plant's leaves on the left, the wall behind the floor lamp and behind the potted plant on the right, the wall behind the sofa, and down to the top of the white skirting board. Make all of it flat, even, pure magenta (#FF00FF): one solid colour with no pattern, no texture, no shading, no shadow, no gradient and no reflection. " +
  "Keep every other pixel exactly unchanged, with its outline exactly where it is: the two curtain panels, the curtain rod with its rings and finials, the window frame, the wooden blind and the garden view, the grey sofa and its throw cushions, the tall plant with its leaves, stems and pot and the side table under it, the floor lamp with its shade and pole, the right side table with its potted plant, the yellow ottoman, the tray with the vase, flowers, candle and books, the rug, the skirting board and the wooden floor. Wherever wallpaper showed between leaves or stems, that gap becomes magenta too. Photorealistic, same camera.";

const photo = await sharp(SRC).resize(1280, 720, { fit: "fill" }).png().toBuffer();
await edit({
  dir: ".stock/room/stack",
  look: "key-wall",
  images: [{ buf: photo, name: "room.png" }],
  prompt,
  quality: "high",
  complexity: "medium",
  dry: process.argv.includes("--dry"),
  again: process.argv.includes("--again"),
});
