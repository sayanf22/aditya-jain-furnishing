// Sofa: the upholstery only (not its legs or the throw cushions on it). The first look is the client's
// photo as it is; every other look is a layer at /demo/room/sofa/<key>-<w>.webp (scripts/room/build-layers.py sofa).
// From the second on, the client's own upholstery fabrics (image_genaration/png/Sofa fabric/). The names only
// describe the picture until the client gives the fabrics' real names.
export const ITEM = { name: "Sofa", pick: "Choose a fabric", collection: ["Upholstery", "upholstery-fabric"] as [string, string] | null, wipe: "1s" };
export const LOOKS: { key: string; name: string; full?: string }[] = [
  { key: "grey", name: "Grey textured" },
  { key: "boucle-beige", name: "Greige boucle" },
  { key: "boucle-grey", name: "Grey boucle", full: "Salt-and-pepper grey boucle" },
  { key: "chenille-green", name: "Sage chenille" },
  { key: "chenille-leaf", name: "Leaf chenille", full: "Greige leaves on taupe chenille" },
  { key: "jacquard-red", name: "Red trellis jacquard", full: "Red and green floral trellis on cream" },
  { key: "jacquard-paisley", name: "Brown damask", full: "Brown ogee damask on greige" },
  { key: "jute-beige", name: "Stone weave", full: "Light stone flecked weave" },
  { key: "jute-taupe", name: "Taupe weave", full: "Fine taupe basket weave" },
  { key: "linen-cream", name: "Off-white linen" },
  { key: "print-chevron", name: "Brown arches", full: "Brown, sand and white arches" },
  { key: "print-paisley", name: "Paisley patchwork" },
  { key: "suede-floral", name: "Grey palm suede", full: "Charcoal palms on pale grey suede" },
  { key: "tweed-pink", name: "Rose tweed" },
  { key: "tweed-sage", name: "Sage tweed" },
  { key: "velvet-rust", name: "Rosewood velvet" },
  { key: "velvet-grey", name: "Silver-grey velvet" },
];
