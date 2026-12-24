"use client";

import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceArea,
  ReferenceLine,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { formatMonthShort } from "@/lib/cpi/areas";
import type { BasePeriod, ConditionBreak, MonthPhase } from "@/lib/retail/reflection";
import { ChartFrame } from "./chart-frame";
import { LegendChip, TooltipBox } from "./chart-parts";

type Row = { ym: number; actual: number | null; full: number | null; phase: MonthPhase | null; note: string | null };

const yen = (value: number) => `${value.toLocaleString("ja-JP", { maximumFractionDigits: 1 })}円`;

export function GenzeiChart({
  rows,
  basePeriod,
  effectiveYm,
  fullPrice,
  simulation,
  breaks,
}: {
  rows: Row[];
  basePeriod: BasePeriod | null;
  effectiveYm: number | null;
  fullPrice: number | null;
  simulation: boolean;
  breaks: ConditionBreak[];
}) {
  if (rows.length === 0) {
    return <p className="mt-4 text-sm text-ink-2">表示期間に価格のある月がありません。</p>;
  }
  const first = rows[0].ym;
  const last = rows[rows.length - 1].ym;
  const inRange = (ym: number) => ym >= first && ym <= last;
  const nearest = (ym: number) => rows.reduce((best, row) => (Math.abs(row.ym - ym) < Math.abs(best - ym) ? row.ym : best), first);
  const baseArea =
    basePeriod && basePeriod.to >= first && basePeriod.from <= last
      ? { x1: nearest(Math.max(basePeriod.from, first)), x2: nearest(Math.min(basePeriod.to, last)) }
      : null;
  const visibleBreaks = breaks.filter((item) => inRange(item.ym) && rows.some((row) => row.ym === item.ym));
  const showFullLine = rows.some((row) => row.full != null);

  return (
    <>
      <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1">
        <LegendChip color="var(--s1)" label="実際の価格（税込）" />
        {fullPrice != null && <LegendChip color="var(--s2)" label="全額反映した場合の価格" />}
        {baseArea && <LegendChip color="var(--grid)" label="基準期間" shape="square" />}
      </div>
      <ChartFrame className="mt-2 h-72 w-full sm:h-80">
        {({ width, height }) => (
          <LineChart width={width} height={height} data={rows} margin={{ top: 16, right: 12, bottom: 4, left: 4 }}>
            <CartesianGrid stroke="var(--grid)" vertical={false} />
            <XAxis
              dataKey="ym"
              tickFormatter={formatMonthShort}
              tickLine={false}
              axisLine={{ stroke: "var(--axis)" }}
              minTickGap={24}
              interval="preserveStartEnd"
              tick={{ fontSize: 12 }}
            />
            <YAxis
              width={56}
              tickLine={false}
              axisLine={false}
              tick={{ fontSize: 12 }}
              domain={["auto", "auto"]}
              tickFormatter={(value: number) => value.toLocaleString("ja-JP")}
            />
            {baseArea && <ReferenceArea x1={baseArea.x1} x2={baseArea.x2} fill="var(--grid)" fillOpacity={0.8} ifOverflow="hidden" />}
            {visibleBreaks.map((item) => (
              <ReferenceLine key={item.ym} x={item.ym} stroke="var(--axis)" strokeDasharray="2 3" label={{ value: "銘柄等の変更", position: "insideTopLeft", fontSize: 10, fill: "var(--text-muted)" }} />
            ))}
            {effectiveYm != null && inRange(effectiveYm) && (
              <ReferenceLine
                x={nearest(effectiveYm)}
                stroke="var(--up)"
                strokeWidth={2}
                label={{ value: "減税実施", position: "insideTopRight", fontSize: 12, fill: "var(--up)" }}
              />
            )}
            {simulation && fullPrice != null && !showFullLine && (
              <ReferenceLine
                y={fullPrice}
                stroke="var(--s2)"
                strokeDasharray="6 4"
                strokeWidth={2}
                ifOverflow="extendDomain"
                label={{ value: "全額反映した場合（想定）", position: "insideBottomLeft", fontSize: 11, fill: "var(--s2)" }}
              />
            )}
            <Tooltip
              content={({ active, payload }) => {
                if (!active || !payload?.length) return null;
                const row = payload[0].payload as Row;
                return (
                  <TooltipBox
                    ym={row.ym}
                    rows={[
                      { color: "var(--s1)", label: "実際の価格", value: row.actual == null ? (row.note ?? "値なし") : yen(row.actual), strong: true },
                      ...(row.full != null ? [{ color: "var(--s2)", label: "全額反映した場合", value: yen(row.full) }] : []),
                      ...(row.phase === "transition" ? [{ color: "var(--up)", label: "移行月", value: "比較に使わない" }] : []),
                    ]}
                  />
                );
              }}
            />
            <Line type="linear" dataKey="actual" stroke="var(--s1)" strokeWidth={2} dot={rows.length <= 24 ? { r: 3 } : false} connectNulls={false} isAnimationActive={false} />
            {showFullLine && (
              <Line type="linear" dataKey="full" stroke="var(--s2)" strokeWidth={2} strokeDasharray="6 4" dot={false} connectNulls={false} isAnimationActive={false} />
            )}
          </LineChart>
        )}
      </ChartFrame>
    </>
  );
}
