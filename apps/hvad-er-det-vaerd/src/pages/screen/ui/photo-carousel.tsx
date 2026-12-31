import { cn } from "@martins-monorepo/ui-lib";
import { useEffect, useState } from "react";

import { imageUrl } from "../../../shared/api/index.ts";
import type { ImageId } from "../../../shared/api/index.ts";

const PHOTO_DURATION_MS = 5000;

export function PhotoCarousel({ images }: { images: readonly ImageId[] }) {
  const [shown, setShown] = useState(0);
  const count = images.length;
  useEffect(() => {
    if (count < 2) {
      return;
    }
    const timer = window.setInterval(() => {
      setShown((index) => (index + 1) % count);
    }, PHOTO_DURATION_MS);
    return () => {
      window.clearInterval(timer);
    };
  }, [count]);
  return images.map((id, index) => (
    <img
      key={id}
      src={imageUrl(id)}
      alt=""
      className={cn(
        "absolute inset-0 size-full object-contain transition-opacity duration-700 motion-reduce:transition-none",
        index === shown ? "opacity-100" : "opacity-0",
      )}
    />
  ));
}
