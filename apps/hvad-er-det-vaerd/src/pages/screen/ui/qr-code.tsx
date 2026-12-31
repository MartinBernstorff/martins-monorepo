import { encode } from "uqr";

export function QrCode({ text, className }: { text: string; className?: string }) {
  const { data, size } = encode(text, { border: 1 });
  const path = data
    .flatMap((row, y) => row.flatMap((isDark, x) => (isDark ? [`M${x} ${y}h1v1h-1z`] : [])))
    .join("");
  return (
    <svg
      viewBox={`0 0 ${size} ${size}`}
      className={className}
      role="img"
      aria-label={`QR-kode til ${text}`}
      shapeRendering="crispEdges"
    >
      <rect width={size} height={size} fill="#fff3cf" />
      <path d={path} fill="#1b1730" />
    </svg>
  );
}
