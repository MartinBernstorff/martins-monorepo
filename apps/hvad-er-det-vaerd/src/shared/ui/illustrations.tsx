import type { ReactNode } from "react";

const INK = "#1b1730";
const SUN_RAYS = 20;

const point = (radius: number, angle: number) =>
  `${(50 + radius * Math.cos(angle)).toFixed(1)},${(50 + radius * Math.sin(angle)).toFixed(1)}`;

const sunRays = Array.from({ length: SUN_RAYS }, (_, index) => {
  const angle = (index * 2 * Math.PI) / SUN_RAYS;
  const width = (Math.PI / SUN_RAYS) * 0.75;
  return {
    angle,
    isWavy: index % 2 === 1,
    straight: `M${point(24, angle - width)}L${point(47, angle)}L${point(24, angle + width)}Z`,
    wavy: `M${point(24, angle - width)}Q${point(34.5, angle - width * 1.9)} ${point(34.5, angle)}T${point(45, angle + width * 0.3)}Q${point(34.5, angle + width * 1.2)} ${point(24, angle + width)}Z`,
  };
});

function starPath(radius: number, points: number) {
  const corners = Array.from({ length: points * 2 }, (_, index) =>
    point(index % 2 === 1 ? radius * 0.42 : radius, (index * Math.PI) / points - Math.PI / 2),
  );
  return `M${corners.join("L")}Z`;
}

function Illustration({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <svg
      viewBox="0 0 100 100"
      aria-hidden="true"
      className={className}
      stroke={INK}
      strokeWidth="2.6"
      strokeLinejoin="round"
      strokeLinecap="round"
      fill="none"
    >
      {children}
    </svg>
  );
}

export function Sun({ className }: { className?: string }) {
  return (
    <Illustration {...(className === undefined ? {} : { className })}>
      {sunRays.map(({ angle, isWavy, straight, wavy }) => (
        <path key={angle} d={isWavy ? wavy : straight} fill={isWavy ? "#e4572e" : "#f7c531"} />
      ))}
      <circle cx="50" cy="50" r="24" fill="#ffd95a" />
      <path d="M39 46q4-4 8 0M53 46q4-4 8 0M50 47v7q-3 1-3 2M42 60q8 6 16 0" />
      <g stroke="none">
        <circle cx="43" cy="49" r="1.7" fill={INK} />
        <circle cx="57" cy="49" r="1.7" fill={INK} />
        <circle cx="38" cy="56" r="3" fill="#ee7a55" />
        <circle cx="62" cy="56" r="3" fill="#ee7a55" />
      </g>
    </Illustration>
  );
}

export function Moon({ className }: { className?: string }) {
  return (
    <Illustration {...(className === undefined ? {} : { className })}>
      <path d="M62 12a40 40 0 1 0 22 62A34 34 0 0 1 62 12Z" fill="#ffe9a3" />
      <path d="M36 44q5-4 9 0M40 47v12l-6 4 7 2q-4 5 4 6" />
      <path d={starPath(11, 5)} transform="translate(26 -14)" fill="#f7c531" />
    </Illustration>
  );
}

export function Star({ className }: { className?: string }) {
  return (
    <Illustration {...(className === undefined ? {} : { className })}>
      <path d={starPath(44, 8)} fill="#f7c531" />
      <path d={starPath(22, 8)} fill="#e4572e" />
      <circle cx="50" cy="50" r="5" fill="#fff3cf" />
    </Illustration>
  );
}

export function Eye({ className }: { className?: string }) {
  return (
    <Illustration {...(className === undefined ? {} : { className })}>
      <path d="M6 50Q50 10 94 50 50 90 6 50Z" fill="#fff" />
      <circle cx="50" cy="50" r="18" fill="#4fa3b8" />
      <circle cx="50" cy="50" r="8" fill={INK} />
      <path d="M50 24V8M28 30 20 16M72 30l8-14M12 38 4 28M88 38l8-10" />
    </Illustration>
  );
}
