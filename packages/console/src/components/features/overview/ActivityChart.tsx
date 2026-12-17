import { scaleLinear } from "d3-scale";
import { curveMonotoneX } from "d3-shape";
import { type PointerEvent, useId, useRef, useState } from "react";

import { GridRows } from "@/components/ui/bklit/grid-rows";
import {
  areaClosedD,
  LinePath,
  linePathD,
} from "@/components/ui/bklit/line-path";
import { useElementSize } from "@/components/ui/bklit/use-element-size";

type DailyActivity = {
  readonly date: Date;
  readonly builds: number;
  readonly submissions: number;
};

const dateLabel = new Intl.DateTimeFormat("en", {
  timeZone: "UTC",
  month: "short",
  day: "numeric",
});
const fullDate = new Intl.DateTimeFormat("en", {
  timeZone: "UTC",
  dateStyle: "medium",
});
const counts = new Intl.NumberFormat("en");
const series = [
  { key: "builds", label: "Builds", color: "var(--primary)", dash: undefined },
  {
    key: "submissions",
    label: "Submitted",
    color: "var(--muted-foreground)",
    dash: "5 5",
  },
] as const;

function SeriesLabel({ item }: { readonly item: (typeof series)[number] }) {
  return (
    <span className="inline-flex items-center gap-2">
      <svg aria-hidden="true" width="21" height="4">
        <line
          x2="21"
          y1="2"
          y2="2"
          stroke={item.color}
          strokeWidth="2.5"
          strokeDasharray={item.dash}
        />
      </svg>
      {item.label}
    </span>
  );
}

/** One row per UTC day, oldest first, including days with no builds. */
export function ActivityChart({
  data,
  buildsOnly = false,
}: {
  readonly buildsOnly?: boolean;
  readonly data: readonly DailyActivity[];
}) {
  if (data.length === 0) return null;
  return <ActivityPlot data={data} buildsOnly={buildsOnly} />;
}

function ActivityPlot({
  data,
  buildsOnly,
}: {
  readonly data: readonly DailyActivity[];
  readonly buildsOnly: boolean;
}) {
  const visibleSeries = buildsOnly ? series.slice(0, 1) : series;
  const gradient = useId();
  const plot = useRef<HTMLDivElement>(null);
  const { width, height } = useElementSize(plot);
  const [selected, setSelected] = useState<number | null>(null);
  const last = data.length - 1;
  const index = Math.min(selected ?? last, last);
  const point = data[index];

  const peak = data.reduce(
    (max, row) => Math.max(max, row.builds, buildsOnly ? 0 : row.submissions),
    1,
  );
  const left = Math.max(24, counts.format(peak).length * 8 + 12);
  const bottom = height - 28;
  const x = scaleLinear([0, last], [left, width - 6]).clamp(true);
  const y = scaleLinear([0, peak], [bottom, 10]).nice(4);
  const ticks = y.ticks(4).filter(Number.isInteger);
  // Keep the last date visible. Its label extends left, unlike the centered ticks.
  const stride = Math.max(
    1,
    Math.ceil((last * 68) / Math.max(1, width - left - 6)),
  );
  const labels = [];
  for (let i = 0; i < last && x(last) - x(i) >= 80; i += stride) {
    labels.push(i);
  }
  labels.push(last);
  const sameValue = point.builds === point.submissions;
  const radius = selected !== null ? 4.5 : 3.5;
  const points = data.map((day, i) => ({ ...day, x: x(i) }));
  const path = {
    curve: curveMonotoneX,
    x: (day: (typeof points)[number]) => day.x,
    y: (day: DailyActivity) => y(day.builds),
  };
  const selectDay = (event: PointerEvent<HTMLDivElement>) => {
    const bounds = event.currentTarget.getBoundingClientRect();
    setSelected(Math.round(x.invert(event.clientX - bounds.left)));
  };

  return (
    <div className="flex min-w-0 flex-col gap-3 text-xs tabular-nums">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        {visibleSeries.map((item) => (
          <SeriesLabel key={item.key} item={item} />
        ))}
        <span className="ml-auto text-muted-foreground">UTC</span>
      </div>
      <div
        ref={plot}
        role="slider"
        tabIndex={0}
        aria-label={
          buildsOnly ? "Daily builds" : "Daily builds and submissions"
        }
        aria-valuemin={0}
        aria-valuemax={last}
        aria-valuenow={index}
        aria-valuetext={`${fullDate.format(point.date)} UTC, builds ${counts.format(point.builds)}${buildsOnly ? "" : `, submitted ${counts.format(point.submissions)}`}`}
        className="relative h-48 w-full cursor-crosshair touch-pan-y rounded-md outline-none select-none focus-visible:ring-2 focus-visible:ring-ring sm:h-56"
        onPointerMove={selectDay}
        onPointerDown={selectDay}
        onPointerLeave={(event) => {
          if (event.pointerType !== "touch") setSelected(null);
        }}
        onFocus={() => setSelected((value) => value ?? last)}
        onBlur={() => setSelected(null)}
        onKeyDown={(event) => {
          const targets: Record<string, number | null> = {
            ArrowLeft: Math.max(0, index - 1),
            ArrowDown: Math.max(0, index - 1),
            ArrowRight: Math.min(last, index + 1),
            ArrowUp: Math.min(last, index + 1),
            Home: 0,
            End: last,
            Escape: null,
          };
          if (Object.hasOwn(targets, event.key)) {
            event.preventDefault();
            setSelected(targets[event.key]);
          }
        }}
      >
        {width > left + 6 && height > 38 && (
          <svg
            width="100%"
            height="100%"
            aria-hidden="true"
            className="fill-muted-foreground"
          >
            <defs>
              <linearGradient id={gradient} x1="0" x2="0" y1="0" y2="1">
                <stop
                  offset="0%"
                  stopColor="var(--primary)"
                  stopOpacity={0.19}
                />
                <stop
                  offset="100%"
                  stopColor="var(--primary)"
                  stopOpacity={0.015}
                />
              </linearGradient>
            </defs>
            <g transform={`translate(${left},0)`}>
              <GridRows width={width - left - 6} scale={y} tickValues={ticks} />
            </g>
            {ticks.map((tick) => (
              <text
                key={tick}
                x={left - 10}
                y={y(tick)}
                dy="0.35em"
                textAnchor="end"
              >
                {counts.format(tick)}
              </text>
            ))}
            {labels.map((i) => (
              <text
                key={i}
                x={x(i)}
                y={height - 4}
                textAnchor={i === last && last > 0 ? "end" : "middle"}
              >
                {dateLabel.format(data[i].date)}
              </text>
            ))}
            <path
              d={areaClosedD(points, { ...path, y0: bottom })}
              fill={`url(#${gradient})`}
            />
            {selected !== null && (
              <line
                x1={x(index)}
                x2={x(index)}
                y1={10}
                y2={bottom}
                stroke="var(--muted-foreground)"
                strokeDasharray="3 3"
              />
            )}
            {visibleSeries.map((item) => (
              <g key={item.key}>
                <LinePath
                  d={linePathD(points, {
                    ...path,
                    y: (day) => y(day[item.key]),
                  })}
                  stroke={item.color}
                  strokeWidth={item.key === "builds" ? 2.5 : 2}
                  strokeDasharray={item.dash}
                />
                <circle
                  cx={x(index)}
                  cy={y(point[item.key])}
                  r={
                    sameValue && item.key === "submissions"
                      ? radius - 1.5
                      : radius
                  }
                  fill={item.color}
                  stroke="var(--card)"
                  strokeWidth={sameValue ? 0 : 2}
                />
              </g>
            ))}
          </svg>
        )}
        {selected !== null && (
          <div
            role="tooltip"
            className="pointer-events-none absolute flex w-44 max-w-full flex-col gap-1.5 rounded-md border bg-popover px-3 py-2 text-popover-foreground shadow-sm"
            style={{
              top: y(point.builds) < bottom / 2 ? Math.max(4, bottom - 82) : 4,
              [x(index) > width / 2 ? "right" : "left"]:
                `min(${Math.min(x(index), width - x(index)) + 12}px, max(0px, 100% - 11rem))`,
            }}
          >
            <span className="font-medium">
              {fullDate.format(point.date)} UTC
            </span>
            {visibleSeries.map((item) => (
              <span
                className="flex items-center justify-between gap-4"
                key={item.key}
              >
                <SeriesLabel item={item} />
                <span className="font-medium">
                  {counts.format(point[item.key])}
                </span>
              </span>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
