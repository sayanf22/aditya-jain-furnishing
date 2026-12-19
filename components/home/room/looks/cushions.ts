// Cushions: at each end of the sofa a printed cushion stands in front of a plain one. A look re-covers
// the four together as the client's own photo of that design pairs them: a second fabric behind the
// print, the print on all four, or the plain beige kept behind it. The first look is the photo as it
// is; every other look is a layer at /demo/room/cushions/<key>-<w>.webp (scripts/room/build-layers.py cushions).
export const ITEM = { name: "Cushions", pick: "Choose a fabric", collection: ["Cushions", "cushions"] as [string, string] | null, wipe: "0.9s" };
export const LOOKS: { key: string; name: string; full?: string }[] = [
  { key: "mono", name: "Black and white print", full: "Black and white print and plain beige" },
  { key: "abstract", name: "Abstract print", full: "Abstract print and plain navy" },
  { key: "jacobean", name: "Jacobean print", full: "Jacobean print and plain navy" },
  { key: "floral", name: "Floral print", full: "Floral print and plain blue-grey" },
  // All four cushions in the one print, as in the client's photo of this design.
  { key: "kilim", name: "Kilim print" },
  { key: "lines", name: "Striped print", full: "Striped print and kilim print" },
  { key: "botanical", name: "Botanical print", full: "Botanical print and plain beige" },
];
