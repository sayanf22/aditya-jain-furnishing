// Photo that is uncovered when it scrolls into view: a panel in the page
// colour slides away upwards while the photo settles from a gentle zoom.
// While the page scrolls, the photo also drifts slowly inside its frame
// (CSS scroll-driven animation, where supported). See ".img-reveal" in
// globals.css. Transform and opacity only.
//
// With `place` (a photo place the dashboard can change, lib/live-images.ts)
// the photo and the placeholder are both rendered and switched with
// `hidden`, so a photo saved since the build shows at once.
import type { CSSProperties } from "react";
import type { ImageSource } from "@/lib/media";
import { LiveEmpty, LiveImg } from "./LivePhoto";
import { PhotoPlaceholder } from "./PhotoPlaceholder";

type Props = {
  image: ImageSource | null;
  /** Live photo place id; without one the photo is the one built into the page. */
  place?: string;
  alt: string;
  sizes: string;
  /** Frame shape and corners, e.g. "aspect-[4/5] rounded-[1.75rem]". */
  className?: string;
  delay?: number;
  /** Colour of the uncovering panel: the background behind the photo. */
  cover?: string;
  eager?: boolean;
};

export function RevealImage({ image: source, place, alt, sizes, className = "", delay = 0, cover, eager = false }: Props) {
  const imgProps = { sizes, alt, loading: eager ? ("eager" as const) : ("lazy" as const), decoding: "async" as const, className: "img-reveal-inner h-full w-full object-cover" };
  return (
    <div
      // No background colour on the frame: it would show as a thin line
      // around the rounded corners while the cover panel slides away.
      className={`img-reveal relative overflow-hidden ${className}`}
      data-reveal
      style={{ ["--reveal-delay" as string]: delay, ...(cover ? { ["--cover" as string]: cover } : {}) } as CSSProperties}
    >
      {place ? (
        <>
          <LiveEmpty place={place} image={source} />
          <div className="img-parallax absolute inset-0">
            <LiveImg place={place} image={source} {...imgProps} />
          </div>
        </>
      ) : (
        <>
          {!source && <PhotoPlaceholder />}
          {source && (
            <div className="img-parallax absolute inset-0">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={source.src} srcSet={source.srcSet} width={source.width} height={source.height} {...imgProps} alt={alt} />
            </div>
          )}
        </>
      )}
    </div>
  );
}
