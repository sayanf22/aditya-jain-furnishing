// Wallpaper: the wall around the window. The first look is the client's photo as it is; every other
// look is a layer at /demo/room/wall/<key>-<w>.webp (scripts/room/build-layers.py wall).
export const ITEM = { name: "Wallpaper", pick: "Choose a wallpaper", collection: ["Wallpapers", "wallpaper"] as [string, string] | null, wipe: "1.2s" };
export const LOOKS: { key: string; name: string; full?: string }[] = [{ key: "floral-peach", name: "Peach floral" }];
