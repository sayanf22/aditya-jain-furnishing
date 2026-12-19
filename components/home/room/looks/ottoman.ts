// Ottoman: the round upholstered ottoman in the middle (not the tray or anything on it). The first look
// is the client's photo as it is; every other look is a layer at /demo/room/ottoman/<key>-<w>.webp
// (scripts/room/build-layers.py ottoman). No collection yet: the client has not said which one it
// belongs to, so the panel shows no View link for it.
export const ITEM = { name: "Ottoman", pick: "Choose a fabric", collection: null as [string, string] | null, wipe: "0.8s" };
export const LOOKS: { key: string; name: string; full?: string }[] = [{ key: "mustard", name: "Mustard textured weave" }];
