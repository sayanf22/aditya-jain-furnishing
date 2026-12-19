// Rug: the large patterned rug on the floor. The first look is the client's photo as it is; every other
// look is a layer at /demo/room/rug/<key>-<w>.webp (scripts/room/build-layers.py rug).
export const ITEM = { name: "Rug", pick: "Choose a rug", collection: ["Carpets & Mats", "carpets-mats"] as [string, string] | null, wipe: "1s" };
export const LOOKS: { key: string; name: string; full?: string }[] = [{ key: "geometric-grey", name: "Grey and ivory geometric" }];
