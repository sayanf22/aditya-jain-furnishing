// Wallpaper: the wall around the window. The first look is the client's photo as it is; every other
// look is a layer at /demo/room/wall/<key>-<w>.webp (scripts/room/build-layers.py wall).
// From the second on, the client's own wallpapers (image_genaration/png/Wallpaper/). The names only describe
// the picture until the client gives the wallpapers' real names.
export const ITEM = { name: "Wallpaper", pick: "Choose a wallpaper", collection: ["Wallpapers", "wallpaper"] as [string, string] | null, wipe: "1.2s" };
export const LOOKS: { key: string; name: string; full?: string }[] = [
  { key: "floral-peach", name: "Peach floral" },
  { key: "palms-green", name: "Green palms", full: "Green and khaki palm leaves on dark brown" },
  { key: "texture-greige", name: "Greige linen texture" },
  { key: "marble-cream", name: "Grey-white marble", full: "Pale grey-white onyx marble" },
  { key: "tropical-sage", name: "Sage tropical", full: "Sage palms with golden blossoms" },
  { key: "texture-silver", name: "Silver bark texture", full: "Pale silver-grey bark texture" },
  { key: "floral-gold", name: "Champagne on charcoal", full: "Champagne flowers on charcoal" },
];
