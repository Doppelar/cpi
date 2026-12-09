"use client";

import { useMemo, useState } from "react";
import { CartesianGrid, Line, LineChart, ReferenceLine, Scatter, ScatterChart, Tooltip, XAxis, YAxis, ZAxis } from "recharts";
import { formatMonth, formatMonthShort } from "@/lib/cpi/areas";
import { formatSigned } from "@/lib/cpi/chart-data";
import {
  alignSeries,
  COMPARE_GROUPS,
  COMPARE_SERIES,
  type CompareMode,
  correlation,
  correlationWord,
  DEFAULT_SELECTION,
  type Point,
  rebaseToCommonStart,
  SCATTER_SERIES,
} from "@/lib/compare/series";
import { LONG_RANGES, type LongRangeId, longRangeStart } from "@/lib/stats/range";
import { ChartFrame } from "./chart-frame";
import { LegendChip, RangeToggle } from "./chart-parts";
import { CsvButton } from "./csv-button";

const COLORS = ["var(--s1)", "var(--s2)", "var(--s3)", "var(--s4)", "var(--text-primary)"];
const seriesOf = (id: string) => COMPARE_SERIES.find((s) => s.id === id);
const labelOf = (id: string) => {
  const series = seriesOf(id);
  if (!series) return id;
  return `${series.label}${series.quarterly ? "（四半期）" : ""}${series.computed ? "※" : ""}`;
};
/** 前年比は符号つき、水準はそのまま（どちらも %） */
const formatValue = (id: string, value: number | null | undefined) => {
  if (value == null) return "—";
  const mode = seriesOf(id)?.mode;
  if (mode === "yoy") return formatSigned(value);
  if (mode === "rate") return `${value.toFixed(2)}%`;
  return value.toFixed(1);
};

const MODE_TEXT: Record<CompareMode, { button: string; title: string }> = {
  yoy: { button: "前年比（%）", title: "前年同月比の推移" },
  index: { button: "指数の動き", title: "指数の推移" },
  rate: { button: "金利・率の水準（%）", title: "金利・率の推移" },
};

/** 選んだ系列の最新月から、期間の分だけ残す */
function sliceRange(data: Record<string, Point[]>, ids: readonly string[], range: LongRangeId): Record<string, Point[]> {
  if (range === "all") return data;
  const last = Math.max(0, ...ids.flatMap((id) => (data[id] ?? []).map((p) => p.ym)));
  if (!last) return data;
  const start = longRangeStart(last, range);
  return Object.fromEntries(Object.entries(data).map(([id, points]) => [id, points.filter((p) => p.ym >= start)]));
}

/** URL を書き換えて、同じ比較を共有できるようにする（ページは読み直さない） */
function updateUrl(mode: CompareMode, ids: string[], x: string, y: string) {
  const params = new URLSearchParams({ mode, s: ids.join(","), x, y });
  window.history.replaceState(null, "", `?${params.toString()}`);
}

export function CompareExplorer({
  data,
  initialMode,
  initialSelection,
  initialX,
  initialY,
}: {
  data: Record<string, Point[]>;
  initialMode: CompareMode;
  initialSelection: string[];
  initialX: string;
  initialY: string;
}) {
  const [mode, setMode] = useState<CompareMode>(initialMode);
  const [selected, setSelected] = useState<string[]>(initialSelection);
  const [range, setRange] = useState<LongRangeId>("all");
  const [x, setX] = useState(initialX);
  const [y, setY] = useState(initialY);
  const [copied, setCopied] = useState(false);
  const options = COMPARE_SERIES.filter((s) => s.mode === mode);

  const visible = selected.filter((id) => (data[id]?.length ?? 0) > 0);
  const missing = selected.filter((id) => (data[id]?.length ?? 0) === 0);
  const ranged = useMemo(() => sliceRange(data, visible, range), [data, visible, range]);
  const scatterRanged = useMemo(() => sliceRange(data, [x, y], range), [data, x, y, range]);
  const rebased = mode === "index" ? rebaseToCommonStart(ranged, visible) : null;
  const chartData = mode === "index" ? (rebased?.data ?? {}) : ranged;
  const rows = alignSeries(chartData, visible);
  const latest = (id: string) => {
    const points = chartData[id] ?? [];
    return points[points.length - 1];
  };
  const corr = correlation(scatterRanged[x] ?? [], scatterRanged[y] ?? []);
  const quarterlyPair = seriesOf(x)?.quarterly || seriesOf(y)?.quarterly;

  const set = (next: { mode?: CompareMode; ids?: string[]; x?: string; y?: string }) => {
    const nextMode = next.mode ?? mode;
    const ids = next.ids ?? selected;
    updateUrl(nextMode, ids, next.x ?? x, next.y ?? y);
  };
  const toggle = (id: string) => {
    const ids = selected.includes(id) ? selected.filter((s) => s !== id) : [...selected, id].slice(-5);
    setSelected(ids);
    set({ ids });
  };

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-line bg-card p-4 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <RangeToggle<CompareMode>
            value={mode}
            onChange={(next) => {
              setMode(next);
              setSelected(DEFAULT_SELECTION[next]);
              set({ mode: next, ids: DEFAULT_SELECTION[next] });
            }}
            options={(["yoy", "index", "rate"] as const).map((id) => ({ id, label: MODE_TEXT[id].button }))}
          />
          <div className="flex items-center gap-2">
            <RangeToggle value={range} onChange={setRange} options={LONG_RANGES} />
            <button
              type="button"
              className="rounded-full border border-line px-3 py-1 text-xs text-ink-2 hover:text-ink"
              onClick={async () => {
                await navigator.clipboard.writeText(window.location.href);
                setCopied(true);
                setTimeout(() => setCopied(false), 2000);
              }}
            >
              {copied ? "コピーしました" : "この比較のURLをコピー"}
            </button>
          </div>
        </div>
        <fieldset className="mt-4">
          <legend className="text-sm font-semibold">比べる指標（5つまで）</legend>
          {COMPARE_GROUPS.map((group) => {
            const list = options.filter((s) => s.group === group);
            if (list.length === 0) return null;
            return (
              <div key={group} className="mt-2 flex flex-wrap items-center gap-2 text-sm">
                <span className="w-20 shrink-0 text-ink-3">{group}</span>
                {list.map((series) => {
                  const on = selected.includes(series.id);
                  const empty = (data[series.id]?.length ?? 0) === 0;
                  return (
                    <button
                      key={series.id}
                      type="button"
                      aria-pressed={on}
                      onClick={() => toggle(series.id)}
                      className={`rounded-full border px-3 py-1 ${on ? "border-accent bg-surface-2 font-semibold text-ink" : "border-line text-ink-2"} ${empty ? "opacity-60" : ""}`}
                      title={series.source}
                    >
                      {series.label}
                      {series.quarterly && "（四半期）"}
                      {series.computed && "※"}
                      {empty && "（準備中）"}
                    </button>
                  );
                })}
              </div>
            );
          })}
        </fieldset>
      </div>

      <div className="rounded-2xl border border-line bg-card p-4 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h2 className="text-lg font-bold">{MODE_TEXT[mode].title}</h2>
            <p className="mt-1 text-sm text-ink-2">
              {mode === "yoy"
                ? "どの指標も「1年前の同じ月（四半期の指標は同じ期）と比べて何%変わったか」です。単位がそろっているので、そのまま重ねています。"
                : mode === "rate"
                  ? "金利・失業率・物価上昇率など、%で表される値そのものです。"
                  : rebased
                  ? `基準の違う指数を、${formatMonth(rebased.baseYm)}を100として揃え直しています（このサイトでの換算）。`
                  : "選んだ指標に共通の月がないため、揃えられません。"}
            </p>
          </div>
          <CsvButton
            filename={`compare-${mode}.csv`}
            headers={["年月", ...visible.map(labelOf)]}
            rows={rows.map((row) => [formatMonth(Number(row.ym)), ...visible.map((id) => row[id] ?? null)])}
          />
        </div>
        <div className="my-3 flex flex-wrap gap-x-4 gap-y-1">
          {visible.map((id, i) => (
            <LegendChip key={id} color={COLORS[i]} label={labelOf(id)} value={formatValue(id, latest(id)?.value)} />
          ))}
        </div>
        {missing.length > 0 && (
          <p className="mb-2 text-xs text-ink-3">まだデータがない指標：{missing.map(labelOf).join("、")}</p>
        )}
        <ChartFrame className="h-72 sm:h-96">
          {({ width, height }) => (
            <LineChart width={width} height={height} data={rows} margin={{ top: 8, right: 12, bottom: 0, left: 0 }}>
              <CartesianGrid vertical={false} stroke="var(--grid)" />
              <XAxis dataKey="ym" tickFormatter={formatMonthShort} tickLine={false} axisLine={{ stroke: "var(--axis)" }} minTickGap={20} />
              <YAxis tickFormatter={(v: number) => (mode === "index" ? `${v}` : `${v}%`)} tickLine={false} axisLine={false} width={44}
                domain={mode === "index" ? ["auto", "auto"] : undefined} />
              <ReferenceLine y={mode === "index" ? 100 : 0} stroke="var(--axis)" />
              <Tooltip
                content={({ active, payload, label }) => {
                  if (!active || !payload?.length) return null;
                  const row = payload[0].payload as Record<string, number | null>;
                  return (
                    <div className="rounded-lg border border-line bg-card px-3 py-2 text-sm shadow">
                      <p className="font-semibold">{formatMonth(Number(label))}</p>
                      {visible.map((id, i) => (
                        <p key={id} className="tabular flex items-center gap-2">
                          <span className="inline-block h-0.5 w-3" style={{ background: COLORS[i] }} />
                          {labelOf(id)} {formatValue(id, row[id])}
                        </p>
                      ))}
                    </div>
                  );
                }}
              />
              {visible.map((id, i) => (
                <Line key={id} dataKey={id} stroke={COLORS[i]} strokeWidth={2} dot={false} isAnimationActive={false} connectNulls={Boolean(seriesOf(id)?.quarterly)} />
              ))}
            </LineChart>
          )}
        </ChartFrame>
      </div>

      <div className="rounded-2xl border border-line bg-card p-4 sm:p-6">
        <h2 className="text-lg font-bold">2つの指標の関係（散布図）</h2>
        <p className="mt-1 text-sm text-ink-2">
          1つの点が1か月分です（四半期の指標を選んだときは1四半期分）。単位が%の指標どうしで比べます。相関があっても、片方がもう片方の原因とは限りません。
        </p>
        <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
          <label className="flex items-center gap-1">
            横軸
            <select className="rounded-lg border border-line bg-card px-2 py-1" value={x}
              onChange={(e) => { setX(e.target.value); set({ x: e.target.value }); }}>
              {SCATTER_SERIES.map((s) => <option key={s.id} value={s.id}>{s.group}：{labelOf(s.id)}{s.mode === "rate" ? "（水準）" : "（前年比）"}</option>)}
            </select>
          </label>
          <label className="flex items-center gap-1">
            縦軸
            <select className="rounded-lg border border-line bg-card px-2 py-1" value={y}
              onChange={(e) => { setY(e.target.value); set({ y: e.target.value }); }}>
              {SCATTER_SERIES.map((s) => <option key={s.id} value={s.id}>{s.group}：{labelOf(s.id)}{s.mode === "rate" ? "（水準）" : "（前年比）"}</option>)}
            </select>
          </label>
        </div>
        <dl className="mt-3 grid grid-cols-3 gap-3 text-sm">
          <div>
            <dt className="text-ink-3">相関係数</dt>
            <dd className="tabular text-xl font-bold">{corr.r == null ? "—" : corr.r.toFixed(2)}</dd>
            <dd className="text-xs text-ink-3">{correlationWord(corr.r)}</dd>
          </div>
          <div>
            <dt className="text-ink-3">サンプル数</dt>
            <dd className="tabular text-xl font-bold">{corr.n}{quarterlyPair ? "四半期" : "か月"}</dd>
          </div>
          <div>
            <dt className="text-ink-3">対象期間</dt>
            <dd className="tabular text-sm font-bold">
              {corr.from && corr.to ? `${formatMonth(corr.from)}〜${formatMonth(corr.to)}` : "—"}
            </dd>
          </div>
        </dl>
        <ChartFrame className="mt-3 h-72 sm:h-96">
          {({ width, height }) => (
            <ScatterChart width={width} height={height} margin={{ top: 8, right: 12, bottom: 24, left: 8 }}>
              <CartesianGrid stroke="var(--grid)" />
              <XAxis type="number" dataKey="x" name={labelOf(x)} tickFormatter={(v: number) => `${v}%`} tickLine={false}
                label={{ value: labelOf(x), position: "insideBottom", offset: -16, fontSize: 12 }} domain={["auto", "auto"]} />
              <YAxis type="number" dataKey="y" name={labelOf(y)} tickFormatter={(v: number) => `${v}%`} tickLine={false} width={48} domain={["auto", "auto"]} />
              <ZAxis range={[40, 40]} />
              <ReferenceLine x={0} stroke="var(--axis)" />
              <ReferenceLine y={0} stroke="var(--axis)" />
              <Tooltip
                content={({ active, payload }) => {
                  if (!active || !payload?.length) return null;
                  const p = payload[0].payload as { ym: number; x: number; y: number };
                  return (
                    <div className="rounded-lg border border-line bg-card px-3 py-2 text-sm shadow">
                      <p className="font-semibold">{formatMonth(p.ym)}</p>
                      <p className="tabular">{labelOf(x)} {formatValue(x, p.x)}</p>
                      <p className="tabular">{labelOf(y)} {formatValue(y, p.y)}</p>
                    </div>
                  );
                }}
              />
              <Scatter data={corr.pairs} fill="var(--s1)" isAnimationActive={false} />
            </ScatterChart>
          )}
        </ChartFrame>
        {corr.n > 0 && corr.n < 24 && (
          <p className="mt-2 text-xs text-ink-3">サンプルが{corr.n}{quarterlyPair ? "四半期" : "か月"}と少ないため、相関係数は大きくぶれます。</p>
        )}
      </div>
    </div>
  );
}
