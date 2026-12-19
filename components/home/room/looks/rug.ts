// Rug: the large patterned rug on the floor. The first look is the client's photo as it is; every other
// look is a layer at /demo/room/rug/<key>-<w>.webp (scripts/room/build-layers.py rug).
// From the second on, the client's own rugs (image_genaration/png/Rugs/). The names only describe the picture
// until the client gives the rugs' real names.
export const ITEM = { name: "Rug", pick: "Choose a rug", collection: ["Carpets & Mats", "carpets-mats"] as [string, string] | null, wipe: "1s" };
export const LOOKS: { key: string; name: string; full?: string }[] = [
  { key: "geometric-grey", name: "Grey and ivory geometric" },
  { key: "stones-blue", name: "Blue-grey stones", full: "Blue and grey stones with ivory lines" },
  { key: "floral-charcoal", name: "Charcoal floral", full: "Ivory and grey flowers on charcoal" },
  { key: "lines-copper", name: "Grey with brown lines", full: "Pale grey with thin brown lines" },
  { key: "blocks-brown", name: "Brown and grey blocks", full: "Brown, grey and ivory blocks" },
  { key: "plush-plum", name: "Plum plush", full: "Dusty plum plush" },
  { key: "streaks-grey", name: "Grey and ivory streaks", full: "Grey and ivory diagonal streaks" },
];
