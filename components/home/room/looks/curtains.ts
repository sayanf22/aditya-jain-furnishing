// Curtains: the two panels at the window. The first look is the client's photo as it is; every other
// look is a layer at /demo/room/curtains/<key>-<w>.webp (scripts/room/build-layers.py curtains).
// The names only describe the picture until the client gives the fabrics' real names.
export const ITEM = { name: "Curtains", pick: "Choose a fabric", collection: ["Curtains & Blinds", "curtains-blinds"] as [string, string] | null, wipe: "1.1s" };
export const LOOKS: { key: string; name: string; full?: string }[] = [
  { key: "peach", name: "Peach sheer" },
  { key: "sage", name: "Sage velvet" },
  // From here on, the client's own curtain fabrics (image_genaration/png/Curtains fabric/).
  { key: "weave-beige", name: "Beige weave", full: "Beige textured weave" },
  { key: "weave-green", name: "Grey-green weave", full: "Grey-green fine weave" },
];
