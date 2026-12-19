// Ottoman: the round upholstered ottoman in the middle (not the tray or anything on it). The first look
// is the client's photo as it is; every other look is a layer at /demo/room/ottoman/<key>-<w>.webp
// (scripts/room/build-layers.py ottoman). From the second on, the client's own table fabrics
// (image_genaration/png/Table fabric/). The page calls the item "Table fabric", after the client's
// folder (the client's choice, 19 Dec 2026); the slug and files stay "ottoman". The names only describe
// the picture until the client gives the fabrics' real names. No collection yet: the client has not said
// which one it belongs to, so the panel shows no View link for it.
export const ITEM = { name: "Table fabric", pick: "Choose a fabric", collection: null as [string, string] | null, wipe: "0.8s" };
export const LOOKS: { key: string; name: string; full?: string }[] = [
  { key: "mustard", name: "Mustard textured weave" },
  { key: "jute-rose", name: "Rose jute weave" },
  { key: "jute-olive", name: "Olive jute weave" },
  { key: "weave-brown", name: "Brown woven" },
  { key: "print-blue", name: "Blue and copper print", full: "Blue and copper abstract print" },
  { key: "suede-blue", name: "Slate blue suede" },
  { key: "houndstooth-grey", name: "Grey houndstooth" },
  { key: "tweed-wine", name: "Wine tweed" },
  { key: "velvet-red", name: "Red velvet" },
  { key: "velvet-olive", name: "Olive velvet" },
  { key: "velvet-camel", name: "Camel velvet" },
];
