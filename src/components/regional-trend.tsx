"use client";

import { useState } from "react";
import { CartesianGrid, Line, LineChart, ReferenceLine, Tooltip, XAxis, YAxis } from "recharts";
import { formatMonthShort } from "@/lib/cpi/areas";
import { type IndexPoint, rebaseIndex } from "@/lib/retail/overall";
import { KOURI_RANGES, type KouriRange, rangeStart } from "@/lib/retail/view";
import { ChartFrame } from "./chart-frame";
import { RangeToggle, TooltipBox } from "./chart-parts";

/** 指数の基準（この年の平均を100にする） */
const BASE_YEAR = 2020;
/** 消費税率が変わった月。2019年10月は標準税率が10%になったが、軽減税率で飲食料品（酒類・外食を除く）は8%のまま */
const TAX_CHANGES = [
  { ym: 201404, label: "消費税5→8%", dy: 0 },
  { ym: 201910, label: "8→10%※", dy: 16 },
];

/** 地図で選んだ都市の、飲食料品全体の長期の推移 */
export function RegionalTrend({ name, history, pending }: { name: string; history: IndexPoint[]; pending: boolean }) {
  const [range, setRange] = useState<KouriRange>("all");
  const rebased = rebaseIndex(history, BASE_YEAR * 100 + 1, BASE_YEAR * 100 + 12);
  const latestYm = history.at(-1)?.ym ?? null;
  const from = latestYm ? rangeStart(latestYm, range) : null;
  const rows = (rebased ?? []).filter((point) => from == null || point.ym >= from);
  const latest = [...rows].reverse().find((point) => point.value != null);

  return (
    <div className={`rounded-xl border border-line p-3 sm:p-4 ${pending ? "opacity-60" : ""}`} aria-busy={pending}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-bold">
          {name}の飲食料品 長期の推移（{BASE_YEAR}年＝100）
          {pending && <span className="ml-2 text-xs font-normal text-ink-2">読み込み中…</span>}
        </h3>
        <RangeToggle<KouriRange> value={range} onChange={setRange} options={KOURI_RANGES} />
      </div>
      {rows.length === 0 ? (
        <p className="mt-2 text-sm text-ink-2">この都市の長期の価格を取得できませんでした（架空の数値は表示しません）。</p>
      ) : (
        <>
          {latest && (
            <p className="mt-1 text-sm text-ink-2">
              最新 <span className="tabular font-bold text-ink">{latest.value!.toFixed(1)}</span>
              {latest.yoy != null && `（前年同月比 ${latest.yoy > 0 ? "+" : ""}${latest.yoy.toFixed(1)}%）`}
            </p>
          )}
          <ChartFrame className="mt-2 h-56 w-full sm:h-64">
            {({ width, height }) => (
              <LineChart width={width} height={height} data={rows} margin={{ top: 12, right: 12, bottom: 4, left: 4 }}>
                <CartesianGrid stroke="var(--grid)" vertical={false} />
                <XAxis dataKey="ym" tickFormatter={formatMonthShort} tickLine={false} axisLine={{ stroke: "var(--axis)" }} minTickGap={24} tick={{ fontSize: 12 }} />
                <YAxis width={44} tickLine={false} axisLine={false} tick={{ fontSize: 12 }} domain={["auto", "auto"]} />
                <ReferenceLine y={100} stroke="var(--axis)" />
                {TAX_CHANGES.filter((change) => rows.some((row) => row.ym === change.ym)).map((change) => (
                  <ReferenceLine
                    key={change.ym}
                    x={change.ym}
                    stroke="var(--text-muted)"
                    strokeDasharray="4 4"
                    label={{ value: change.label, position: "insideTopLeft", fontSize: 11, fill: "var(--text-secondary)", dy: change.dy }}
                  />
                ))}
                <Tooltip
                  content={({ active, payload }) => {
                    if (!active || !payload?.length) return null;
                    const row = payload[0].payload as IndexPoint;
                    return (
                      <TooltipBox
                        ym={row.ym}
                        rows={[
                          { color: "var(--s1)", label: `指数（${row.items}品目）`, value: row.value == null ? "値なし" : row.value.toFixed(1), strong: true },
                          ...(row.yoy != null
                            ? [{ color: "transparent", label: "前年同月比", value: `${row.yoy > 0 ? "+" : ""}${row.yoy.toFixed(1)}%` }]
                            : []),
                        ]}
                      />
                    );
                  }}
                />
                <Line type="linear" dataKey="value" stroke="var(--s1)" strokeWidth={2} dot={rows.length <= 24 ? { r: 3 } : false} connectNulls={false} isAnimationActive={false} />
              </LineChart>
            )}
          </ChartFrame>
          <p className="mt-1 text-xs text-ink-2">
            下の「飲食料品 全体」と同じ計算（品目ごとの前年同月比の幾何平均をつないだ指数）を、{BASE_YEAR}年の平均が100になるようにそろえたものです。※2019年10月に消費税は10%になりましたが、軽減税率により飲食料品（酒類・外食を除く）は8%のままです。消費税の導入（1989年4月・3%）と3→5%（1997年4月）は、このデータ（小売物価統計の月次、2000年1月から）より前のため線は引いていません。
          </p>
        </>
      )}
    </div>
  );
}
