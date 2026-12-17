// Adapted from @bklit/grid (grid-lines.tsx). MIT, see ./LICENSE.
export function GridRows({
  scale,
  width,
  tickValues,
}: {
  readonly scale: (tick: number) => number;
  readonly width: number;
  readonly tickValues: readonly number[];
}) {
  return (
    <g fill="transparent" shapeRendering="crispEdges" stroke="var(--border)">
      {tickValues.map((tick) => (
        <line
          key={tick}
          x1={0}
          x2={width}
          y1={scale(tick)}
          y2={scale(tick)}
          strokeDasharray={tick === 0 ? undefined : "4 4"}
        />
      ))}
    </g>
  );
}
