// Sofa: the upholstery only (not its legs or the throw cushions on it). The first look is the client's
// photo as it is; every other look is a layer at /demo/room/sofa/<key>-<w>.webp (scripts/room/build-layers.py sofa).
export const ITEM = { name: "Sofa", pick: "Choose a fabric", collection: ["Upholstery", "upholstery-fabric"] as [string, string] | null, wipe: "1s" };
export const LOOKS: { key: string; name: string; full?: string }[] = [{ key: "grey", name: "Grey textured" }];
