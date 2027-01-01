import type { Asset, AssetId } from "../../../entities/budget/index.ts";

const ASSET_COLORS = [
  { stroke: "stroke-blue-500", swatch: "bg-blue-500" },
  { stroke: "stroke-orange-500", swatch: "bg-orange-500" },
  { stroke: "stroke-emerald-500", swatch: "bg-emerald-500" },
  { stroke: "stroke-violet-500", swatch: "bg-violet-500" },
  { stroke: "stroke-rose-500", swatch: "bg-rose-500" },
  { stroke: "stroke-amber-500", swatch: "bg-amber-500" },
  { stroke: "stroke-sky-500", swatch: "bg-sky-500" },
  { stroke: "stroke-lime-600", swatch: "bg-lime-600" },
] as const;

const FALLBACK_COLOR = { stroke: "stroke-zinc-400", swatch: "bg-zinc-400" } as const;

export const TOTAL_COLOR = { stroke: "stroke-foreground", swatch: "bg-foreground" } as const;

export type SeriesColor =
  | (typeof ASSET_COLORS)[number]
  | typeof FALLBACK_COLOR
  | typeof TOTAL_COLOR;

export function assetColor(assets: readonly Asset[], assetId: AssetId): SeriesColor {
  return ASSET_COLORS[assets.findIndex(({ id }) => id === assetId)] ?? FALLBACK_COLOR;
}
