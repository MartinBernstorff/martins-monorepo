import type { LiveGame } from "../../../shared/api/index.ts";
import { TarotCard } from "../../../shared/ui/index.ts";
import { denmarkOutline, findPlace } from "../lib/find-place.ts";

export function DenmarkMap({
  location,
  className,
}: {
  location: NonNullable<LiveGame["item"]>["location"];
  className?: string;
}) {
  const place = findPlace(location);
  if (location === "") {
    return null;
  }
  return (
    <TarotCard title={location} {...(className === undefined ? {} : { className })}>
      {place === null ? null : (
        <svg
          viewBox="-3 -3 106 87"
          className="size-full bg-sky-day"
          stroke="#1b1730"
          strokeLinejoin="round"
          role="img"
          aria-label={`Kort over Danmark med ${location} markeret`}
        >
          <path d={denmarkOutline} fill="#fff3cf" strokeWidth="0.7" />
          <g transform={`translate(${place.x} ${place.y})`} strokeWidth="1.3">
            <g className="pin-drop">
              <path d="M0 0C-3-6-7-9-7-14a7 7 0 0 1 14 0C7-9 3-6 0 0Z" fill="#e2553a" />
              <circle cy="-14" r="2.6" fill="#fff3cf" />
            </g>
          </g>
        </svg>
      )}
    </TarotCard>
  );
}
