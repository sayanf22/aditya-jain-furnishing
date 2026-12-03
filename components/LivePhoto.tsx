"use client";

// A photo place's <img> and its no-photo placeholder (lib/live-images.ts).
// Both are always in the markup and switched with `hidden`, so the Worker can
// swap a photo in the HTML and the page's scripts agree with it: the element
// structure is the same whether or not the place has a photo.
import type { ImgHTMLAttributes } from "react";
import { resolveLive, type ImageSource } from "@/lib/live-images";
import { PhotoPlaceholder } from "./PhotoPlaceholder";
import { useLiveMap } from "./useLiveImages";

type ImgProps = Omit<ImgHTMLAttributes<HTMLImageElement>, "src" | "srcSet" | "width" | "height" | "hidden">;

export function LiveImg({ place, image, ...props }: { place: string; image: ImageSource | null } & ImgProps) {
  const source = resolveLive(useLiveMap(), place, image);
  return (
    // eslint-disable-next-line @next/next/no-img-element, jsx-a11y/alt-text
    <img
      data-live={place}
      src={source?.src}
      srcSet={source?.srcSet}
      width={source?.width}
      height={source?.height}
      hidden={!source}
      {...props}
    />
  );
}

export function LiveEmpty({ place, image, className }: { place: string; image: ImageSource | null; className?: string }) {
  const source = resolveLive(useLiveMap(), place, image);
  return <PhotoPlaceholder data-live-empty={place} hidden={!!source} className={className} />;
}
