"use client";

import { useState } from "react";
import { CartesianGrid, Line, LineChart, ReferenceLine, Tooltip, XAxis, YAxis } from "recharts";
import { formatMonthShort } from "@/lib/cpi/areas";
import { FOOD_TARGET_RULE, type IndexPoint, MIN_CHAIN_ITEMS, type OverallResult, rebaseIndex } from "@/lib/retail/overall";
import { KOURI_RANGES, type KouriRange, rangeStart } from "@/lib/retail/view";
import { formatYm } from "@/lib/retail/reflection";
import { ChartFrame } from "./chart-frame";
import { LegendChip, RangeToggle, TooltipBox } from "./chart-parts";

const pct = (value: number | null | undefined) => (value == null ? null : `${value.toFixed(1)}%`);
const yen = (value: number) => `${value.toLocaleString("ja-JP", { maximumFractionDigits: 1 })}円`;

export function GenzeiOverall({
  areaName,
  result,
  history,
  effectiveYm,
  onSelectItem,
  error,
  stale,
}: {
  areaName: string;
  result: OverallResult;
  history: IndexPoint[];
  effectiveYm: number | null;
  onSelectItem: (code: string) => void;
  error: string | null;
  stale: boolean;
}) {
  const simulation = result.mode === "simulation";
  const ranked = [...result.used].filter((item) => item.rate != null).sort((a, b) => (b.rate ?? 0) - (a.rate ?? 0));
  const top = ranked.slice(0, 5);
  const bottom = ranked.slice(-5).reverse();
  const maxBucket = Math.max(1, ...result.buckets.map((bucket) => bucket.count));
  const [range, setRange] = useState<KouriRange>("10y");
  const fullLevel = Math.round((100 - result.expectedDrop) * 100) / 100;
  const rebased = result.basePeriod ? rebaseIndex(history, result.basePeriod.from, result.basePeriod.to) : null;
  const latestYm = history.at(-1)?.ym ?? null;
  const from = latestYm ? rangeStart(latestYm, range) : null;
  const rows = (rebased ?? [])
    .filter((point) => from == null || point.ym >= from)
    .map((point) => ({ ...point, full: effectiveYm != null && point.ym >= effectiveYm ? fullLevel : null }));

  return (
    <section aria-labelledby="genzei-overall" className="space-y-4 rounded-2xl border border-line bg-card p-4 sm:p-6">
      <div>
        <h2 id="genzei-overall" className="text-lg font-bold">
          {areaName}の飲食料品 全体
          {simulation && <span className="ml-2 rounded-full bg-surface-2 px-2 py-0.5 align-middle text-xs font-semibold text-ink-2">シミュレーション</span>}
        </h2>
        <p className="mt-1 text-sm text-ink-2">
          対象の品目（{FOOD_TARGET_RULE}）それぞれの「価格 ÷ 基準価格」を、品目数で割った幾何平均でまとめた指標です。
          品目の重みづけ（家計でどれだけ買うか）はしていません。
        </p>
      </div>

      {error && (
        <p role="alert" className="rounded-xl border border-up bg-up-soft p-3 text-sm">
          {stale
            ? `e-Stat から最新の値を取り直せなかったため、前に保存した値を表示しています（${error}）。`
            : `全体の価格を取得できませんでした（${error}）。架空の数値は表示しません。`}
        </p>
      )}

      {simulation && (
        <p className="rounded-xl border border-line bg-surface-2 p-3 text-sm text-ink-2">
          {result.simulationReason ?? "実施前です"}。全体の実績の反映率は、実施後の調査結果が出てから表示します。
        </p>
      )}

      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat
          label="比べられた品目"
          value={`${result.used.length}品目`}
          sub={`対象 ${result.targetCount}品目のうち（除外 ${result.excluded.length}）`}
        />
        <Stat label="想定下落率" value={pct(result.expectedDrop) ?? "—"} sub="税率の差が全額反映された場合" />
        <Stat
          label="実際の下落率（全体）"
          value={simulation ? "—" : (pct(result.actualDrop) ?? "算出対象外")}
          sub={simulation ? "実施後に表示" : result.compareYm ? `${formatYm(result.compareYm)}と基準期間の比較` : "—"}
        />
        <Stat
          label="反映率（全体）"
          value={simulation ? "—" : (pct(result.rate) ?? "算出対象外")}
          sub={simulation ? "実施後に表示" : `品目別の中央値 ${pct(result.medianRate) ?? "—"}`}
          strong
        />
      </dl>
      {result.basePeriod && (
        <p className="text-xs text-ink-2">
          基準期間: {formatYm(result.basePeriod.from)}〜{formatYm(result.basePeriod.to)}（実施日の直前3か月。実施前で調査結果がまだないあいだは最新の3か月）
        </p>
      )}

      {rows.length > 0 && (
        <div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-bold">全体の価格の動き（基準期間＝100）</h3>
            <RangeToggle<KouriRange> value={range} onChange={setRange} options={KOURI_RANGES} />
          </div>
          <p className="mt-1 text-xs text-ink-2">
            毎月、品目ごとの「前年の同じ月からの価格の比」を幾何平均して、前年同月の水準につないだ指数です（連鎖方式）。
            前の月とつなぐと、旬のある野菜や果物の値動きで線が下へずれていくため、季節が同じ月どうしで比べています。
            銘柄や表示単位が変わった品目は、変わる前と後を比べません。調査を終えた品目も、調査していた期間は使います。
            比べられる品目が{MIN_CHAIN_ITEMS}未満の月は線を途切れさせます。家計の支出額による重みづけはしていないため、消費者物価指数（CPI）とは一致しません。
          </p>
          <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1">
            <LegendChip color="var(--s1)" label="対象品目の価格（幾何平均）" />
            {rows.some((row) => row.full != null) && <LegendChip color="var(--s2)" label="全額反映した場合" />}
          </div>
          <ChartFrame className="mt-2 h-60 w-full sm:h-72">
            {({ width, height }) => (
              <LineChart width={width} height={height} data={rows} margin={{ top: 12, right: 12, bottom: 4, left: 4 }}>
                <CartesianGrid stroke="var(--grid)" vertical={false} />
                <XAxis dataKey="ym" tickFormatter={formatMonthShort} tickLine={false} axisLine={{ stroke: "var(--axis)" }} minTickGap={24} tick={{ fontSize: 12 }} />
                <YAxis width={44} tickLine={false} axisLine={false} tick={{ fontSize: 12 }} domain={["auto", "auto"]} />
                <ReferenceLine y={100} stroke="var(--axis)" />
                {effectiveYm != null && rows.some((row) => row.ym === effectiveYm) && (
                  <ReferenceLine x={effectiveYm} stroke="var(--up)" strokeWidth={2} label={{ value: "減税実施", position: "insideTopRight", fontSize: 12, fill: "var(--up)" }} />
                )}
                {simulation && (
                  <ReferenceLine
                    y={fullLevel}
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
                    const row = payload[0].payload as (typeof rows)[number];
                    return (
                      <TooltipBox
                        ym={row.ym}
                        rows={[
                          { color: "var(--s1)", label: `対象品目（${row.items}品目）`, value: row.value == null ? "値なし" : row.value.toFixed(1), strong: true },
                          ...(row.yoy != null ? [{ color: "transparent", label: "前年同月比", value: `${row.yoy > 0 ? "+" : ""}${row.yoy.toFixed(1)}%` }] : []),
                          ...(row.full != null ? [{ color: "var(--s2)", label: "全額反映した場合", value: row.full.toFixed(1) }] : []),
                        ]}
                      />
                    );
                  }}
                />
                <Line type="linear" dataKey="value" stroke="var(--s1)" strokeWidth={2} dot={rows.length <= 24 ? { r: 3 } : false} connectNulls={false} isAnimationActive={false} />
                <Line type="linear" dataKey="full" stroke="var(--s2)" strokeWidth={2} strokeDasharray="6 4" dot={false} connectNulls={false} isAnimationActive={false} />
              </LineChart>
            )}
          </ChartFrame>
        </div>
      )}

      {!simulation && ranked.length > 0 && (
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <h3 className="font-bold">品目別の反映率の分布</h3>
            <ul className="mt-2 space-y-1 text-sm">
              {result.buckets.map((bucket) => (
                <li key={bucket.label} className="grid grid-cols-[8rem_1fr_3rem] items-center gap-2">
                  <span className="text-ink-2">{bucket.label}</span>
                  <span className="h-3 rounded-sm bg-surface-2">
                    <span className="block h-3 rounded-sm bg-accent" style={{ width: `${(bucket.count / maxBucket) * 100}%` }} />
                  </span>
                  <span className="tabular text-right">{bucket.count}</span>
                </li>
              ))}
            </ul>
          </div>
          <div className="grid grid-cols-2 gap-3 text-sm">
            <ItemList title="反映率が高い品目" items={top} onSelectItem={onSelectItem} />
            <ItemList title="反映率が低い品目" items={bottom} onSelectItem={onSelectItem} />
          </div>
        </div>
      )}

      {result.excluded.length > 0 && (
        <details className="text-sm">
          <summary className="cursor-pointer text-ink-2 hover:text-ink">比べられなかった品目（{result.excluded.length}）とその理由</summary>
          <ul className="mt-2 max-h-64 space-y-1 overflow-auto">
            {result.excluded.map((item) => (
              <li key={item.code} className="text-ink-2">
                <span className="font-semibold text-ink">{item.name}</span>: {item.reason}
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}

function ItemList({
  title,
  items,
  onSelectItem,
}: {
  title: string;
  items: { code: string; name: string; base: number; price: number; rate: number | null }[];
  onSelectItem: (code: string) => void;
}) {
  return (
    <div>
      <h3 className="font-bold">{title}</h3>
      <ul className="mt-2 space-y-1">
        {items.map((item) => (
          <li key={item.code}>
            <button type="button" onClick={() => onSelectItem(item.code)} className="text-left hover:underline">
              {item.name}
            </button>
            <span className="tabular block text-xs text-ink-2">
              {pct(item.rate)}（{yen(item.base)}→{yen(item.price)}）
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Stat({ label, value, sub, strong }: { label: string; value: string; sub: string; strong?: boolean }) {
  return (
    <div className="rounded-xl border border-line bg-card p-3">
      <dt className="text-xs text-ink-2">{label}</dt>
      <dd className={`tabular mt-1 font-bold ${strong ? "text-2xl" : "text-xl"}`}>{value}</dd>
      <dd className="mt-1 text-xs text-ink-2">{sub}</dd>
    </div>
  );
}
