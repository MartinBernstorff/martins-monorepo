import { cn, formatDkk, formatIsoDate } from "@martins-monorepo/ui-lib";

import type { IsoDate } from "../../../entities/budget/index.ts";
import { formatShort, niceStep } from "../../../shared/lib/chart-scale.ts";
import type { SeriesColor } from "./asset-colors.ts";

const GRID_LINES = 4;
const HEADROOM = 1.05;
const MAX_YEAR_LABELS = 7;
const LAST_LABEL_PERCENT = 97;

export type ChartSeries = {
  key: string;
  label: string;
  color: SeriesColor;
  points: readonly (number | undefined)[];
  forecastFrom: IsoDate;
  isEmphasized?: boolean;
  recordedDates?: ReadonlySet<IsoDate>;
};

function yearTicks(start: IsoDate, end: IsoDate) {
  const first = Number(start.slice(0, 4)) + 1;
  const last = Number(end.slice(0, 4));
  const every = Math.max(1, Math.ceil((last - first + 1) / MAX_YEAR_LABELS));
  return Array.from({ length: Math.floor((last - first) / every) + 1 }, (_, index) => {
    const year = first + index * every;
    return { year, time: Date.UTC(year, 0, 1) };
  });
}

export function SavingsChart({
  label,
  dates,
  today,
  series,
}: {
  label: string;
  dates: readonly IsoDate[];
  today: IsoDate;
  series: readonly ChartSeries[];
}) {
  const start = dates[0] ?? today;
  const end = dates.at(-1) ?? today;
  const startTime = Date.parse(start);
  const timeSpan = Math.max(Date.parse(end) - startTime, 1);
  const xOfTime = (time: number) => ((time - startTime) / timeSpan) * 100;
  const x = (date: IsoDate) => xOfTime(Date.parse(date));

  const amounts = series.flatMap(({ points }) => points.filter((point) => point !== undefined));
  const top = Math.max(0, ...amounts) * HEADROOM || (amounts.some((amount) => amount < 0) ? 0 : 1);
  const bottom = Math.min(0, ...amounts) * HEADROOM;
  const y = (amount: number) => ((top - amount) / (top - bottom)) * 100;
  const step = niceStep((top - bottom) / GRID_LINES);
  const firstGrid = Math.ceil(bottom / step);
  const gridValues = Array.from(
    { length: Math.floor(top / step) - firstGrid + 1 },
    (_, index) => (firstGrid + index) * step,
  );

  const linePoints = (entry: ChartSeries, isShown: (date: IsoDate) => boolean) =>
    dates
      .flatMap((date, index) => {
        const amount = entry.points[index];
        return amount === undefined || !isShown(date) ? [] : [`${x(date)},${y(amount)}`];
      })
      .join(" ");

  return (
    <figure
      aria-label={`${label}, from ${formatIsoDate(start)} to ${formatIsoDate(end)}. Dashed lines are the forecast.`}
      className="relative h-72 w-full text-[11px] text-muted-foreground tabular-nums"
    >
      <div className="absolute top-4 right-0 bottom-6 left-14">
        {gridValues.map((amount) => (
          <div
            key={amount}
            className={cn(
              "absolute inset-x-0 border-t",
              amount === 0 ? "border-muted-foreground" : "border-border",
            )}
            style={{ top: `${y(amount)}%` }}
          >
            <span className="absolute right-full -translate-y-1/2 pr-2 whitespace-nowrap">
              {formatShort(amount)}
            </span>
          </div>
        ))}
        {yearTicks(start, end)
          .map(({ year, time }) => ({ year, left: xOfTime(time) }))
          .filter(({ left }) => left <= LAST_LABEL_PERCENT)
          .map(({ year, left }) => (
            <span
              key={year}
              className="absolute top-full -translate-x-1/2 pt-1.5"
              style={{ left: `${left}%` }}
            >
              {year}
            </span>
          ))}
        <div
          className="absolute inset-y-0 border-l border-dotted border-muted-foreground"
          style={{ left: `${x(today)}%` }}
        >
          <span
            className={cn(
              "absolute bottom-full whitespace-nowrap",
              x(today) > 5 && "-translate-x-1/2",
            )}
          >
            Today
          </span>
        </div>
        <svg
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          className="absolute inset-0 size-full overflow-visible"
          aria-hidden="true"
        >
          {series.map((entry) => (
            <g
              key={entry.key}
              fill="none"
              strokeWidth={entry.isEmphasized === true ? 2.5 : 1.5}
              strokeLinejoin="round"
              className={entry.color.stroke}
            >
              <polyline
                vectorEffect="non-scaling-stroke"
                points={linePoints(entry, (date) => date <= entry.forecastFrom)}
              />
              <polyline
                vectorEffect="non-scaling-stroke"
                strokeDasharray="5 4"
                points={linePoints(entry, (date) => date >= entry.forecastFrom)}
              />
            </g>
          ))}
        </svg>
        {series.flatMap((entry) =>
          dates.flatMap((date, index) => {
            const amount = entry.points[index];
            return amount === undefined || entry.recordedDates?.has(date) !== true
              ? []
              : [
                  <span
                    key={`${entry.key}-${date}`}
                    className={cn(
                      "absolute size-1.5 -translate-1/2 rounded-full",
                      entry.color.swatch,
                    )}
                    style={{ left: `${x(date)}%`, top: `${y(amount)}%` }}
                  />,
                ];
          }),
        )}
        {dates.map((date, index) => (
          <DateReadout
            key={date}
            date={date}
            isForecast={date > today}
            at={x(date)}
            from={(x(dates[index - 1] ?? date) + x(date)) / 2}
            to={(x(date) + x(dates[index + 1] ?? date)) / 2}
            amounts={series.flatMap((entry) => {
              const amount = entry.points[index];
              return amount === undefined ? [] : [{ entry, amount }];
            })}
          />
        ))}
      </div>
    </figure>
  );
}

function DateReadout({
  date,
  isForecast,
  at,
  from,
  to,
  amounts,
}: {
  date: IsoDate;
  isForecast: boolean;
  at: number;
  from: number;
  to: number;
  amounts: readonly { entry: ChartSeries; amount: number }[];
}) {
  const width = to - from;
  return (
    <div
      className="group absolute inset-y-0"
      style={{ left: `${from}%`, width: `${width}%` }}
      aria-hidden="true"
    >
      <div
        className="pointer-events-none absolute inset-y-0 z-10 hidden border-l border-foreground/40 group-hover:block"
        style={{ left: `${width === 0 ? 0 : ((at - from) / width) * 100}%` }}
      >
        <div
          className={cn(
            "absolute top-1 min-w-44 rounded-md border bg-popover px-2.5 py-1.5 text-xs text-popover-foreground shadow-md",
            at > 50 ? "right-2" : "left-2",
          )}
        >
          <div className="font-medium whitespace-nowrap">
            {formatIsoDate(date)}
            {isForecast ? (
              <span className="font-normal text-muted-foreground">{" · forecast"}</span>
            ) : undefined}
          </div>
          {amounts.map(({ entry, amount }) => (
            <div key={entry.key} className="flex items-center gap-1.5 whitespace-nowrap">
              <span className={cn("size-2 rounded-xs", entry.color.swatch)} />
              {entry.label}
              <span className="ml-auto pl-4">{formatDkk(amount)}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
