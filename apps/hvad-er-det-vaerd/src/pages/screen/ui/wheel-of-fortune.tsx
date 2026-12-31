import type { LiveGame, Wheel } from "../../../shared/api/index.ts";
import { MECHANICS, WHEEL_OUTCOMES } from "../../../shared/lib/index.ts";

const SECTORS = [
  { outcome: "double", color: "#ffd95a" },
  { outcome: "half", color: "#6cb6c9" },
  { outcome: "triple", color: "#e2553a" },
  { outcome: "reversed", color: "#fff3cf" },
] as const satisfies readonly { outcome: Wheel; color: string }[];
const COPIES = [0, 1];
const SECTOR_DEGREES = 360 / (SECTORS.length * COPIES.length);
const FULL_TURNS = 6;

const wedge = (() => {
  const angle = (SECTOR_DEGREES / 2) * (Math.PI / 180);
  const x = 48 * Math.sin(angle);
  const y = -48 * Math.cos(angle);
  return `M0 0L${-x} ${y}A48 48 0 0 1 ${x} ${y}Z`;
})();

function restingAngle(outcome: Wheel | null) {
  const index = SECTORS.findIndex((sector) => sector.outcome === outcome);
  return index === -1 ? 0 : FULL_TURNS * 360 - index * SECTOR_DEGREES;
}

export function WheelOfFortune({ game }: { game: LiveGame }) {
  const { icon, name, description } = MECHANICS.wheel;
  return (
    <div className="absolute inset-0 flex items-center justify-center gap-[5cqw]">
      <svg viewBox="-52 -56 104 108" className="h-[50cqw]" stroke="#1b1730" strokeWidth="1.2">
        <g className="wheel" style={{ transform: `rotate(${restingAngle(game.wheel)}deg)` }}>
          {COPIES.flatMap((copy) =>
            SECTORS.map(({ outcome, color }, index) => (
              <g
                key={`${outcome}${copy}`}
                transform={`rotate(${(copy * SECTORS.length + index) * SECTOR_DEGREES})`}
              >
                <path d={wedge} fill={color} />
                <text
                  y="-31"
                  textAnchor="middle"
                  fontSize="11"
                  fontWeight="800"
                  fill="#1b1730"
                  stroke="none"
                >
                  {WHEEL_OUTCOMES[outcome].short}
                </text>
              </g>
            )),
          )}
          <circle r="7" fill="#fff3cf" />
        </g>
        <path d="M-5-55H5L0-43Z" fill="#fffaf0" />
      </svg>
      <div className="w-[36cqw] text-white">
        <p className="font-bold font-heading text-[5cqw] leading-none">
          {icon} {name}
        </p>
        <p className="mt-[1.5cqw] min-h-[12cqw] text-[2.4cqw] leading-snug">
          {game.wheel === null ? (
            description
          ) : (
            <strong className="wheel-result block font-heading text-[5cqw] text-sticker leading-none">
              {WHEEL_OUTCOMES[game.wheel].name}
            </strong>
          )}
        </p>
      </div>
    </div>
  );
}
