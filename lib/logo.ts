// srcset of a logo in public/brand/: the smaller copies made by scripts/stock/logo-sizes.mjs and the
// 600 px original. Plain module (no "use client"), so the header and the footer can both use it.
export const logoSrcSet = (name: "logo-color" | "logo-light") =>
  `${[180, 360, 540].map((w) => `/brand/${name}-${w}.webp ${w}w`).join(", ")}, /brand/${name}.webp 600w`;
