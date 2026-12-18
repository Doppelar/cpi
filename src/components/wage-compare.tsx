"use client";

import { useMemo, useState } from "react";
import { CartesianGrid, Line, LineChart, ReferenceLine, Tooltip, XAxis, YAxis } from "recharts";
import { formatSigned } from "@/lib/cpi/chart-data";
import {
  commonBaseYears,
  type Frequency,
  formatPeriod,
  formatPeriodShort,
  joinPoints,
  latestMonthly,
  type RangeKey,
  rebaser,
  type Row,
  type SeriesSet,
  sliceRange,
} from "@/lib/chingin/compare";
import { ChartFrame } from "./chart-frame";
import { LegendChip, RangeToggle } from "./chart-parts";
import { CsvButton } from "./csv-button";
import { DataTable } from "./trend-charts";

type Worker = "all" | "general" | "part";
type Mode = "index" | "yoy";

export type CardMeta = {
  /** 指標ID → 最新月の出典の説明（速報・確報、更新日・取得日） */
  [indicator: string]: { source: string; date: string } | undefined;
};

export type CompareProps = {
  series: SeriesSet;
  latestMeta: CardMeta;
  /** CSV に書く出典の行 */
  sourceNotes: string[][];
};

const WORKERS: { id: Worker; label: string }[] = [
  { id: "all", label: "全体" },
  { id: "general", label: "一般労働者" },
  { id: "part", label: "パートタイム労働者" },
];
const RANGE_OPTIONS: { id: RangeKey; label: string }[] = [
  { id: "5y", label: "直近5年" },
  { id: "10y", label: "直近10年" },
  { id: "all", label: "全期間" },
];

/** 2024年1月分確報で労働者数の推計を更新（ベンチマーク更新）し、指数に断層がある */
const BENCHMARK = { monthly: "2024-01", annual: "2024" } as const;

const num = (value: Row[string] | undefined) => (typeof value === "number" ? value : null);
const fixed = (value: number | null) => (value == null ? "—" : value.toFixed(1));
const yen = (value: number | null) => (value == null ? "—" : `${Math.round(value).toLocaleString("ja-JP")}円`);
const pct = (value: number | null) => formatSigned(value);

type LineSpec = { key: string; label: string; color: string; dashed?: boolean; width?: number; format: (v: number | null) => string };

function Chart({
  rows,
  lines,
  frequency,
  percent,
  breakAt,
  unit,
}: {
  rows: Row[];
  lines: LineSpec[];
  frequency: Frequency;
  percent: boolean;
  breakAt?: string | null;
  unit: string;
}) {
  const hasBreak = breakAt != null && rows.some((row) => row.period === breakAt);
  return (
    <ChartFrame className="h-64 sm:h-80">
      {({ width, height }) => (
        <LineChart width={width} height={height} data={rows} margin={{ top: 16, right: 12, bottom: 0, left: 0 }}>
          <CartesianGrid vertical={false} stroke="var(--grid)" />
          <XAxis
            dataKey="period"
            tickFormatter={formatPeriodShort}
            tickLine={false}
            axisLine={{ stroke: "var(--axis)" }}
            minTickGap={24}
            interval="preserveStartEnd"
          />
          <YAxis
            tickFormatter={(value: number) => (percent ? `${value}%` : unit === "円" ? `${Math.round(value / 1000)}千` : String(value))}
            tickLine={false}
            axisLine={false}
            width={48}
            domain={["auto", "auto"]}
          />
          {percent && <ReferenceLine y={0} stroke="var(--axis)" />}
          {hasBreak && (
            <ReferenceLine
              x={breakAt ?? undefined}
              stroke="var(--axis)"
              strokeDasharray="3 3"
              label={{ value: "断層", position: "insideTopRight", fill: "var(--ink-3, #888)", fontSize: 11 }}
            />
          )}
          <Tooltip
            content={({ active, payload }) => {
              if (!active || !payload?.length) return null;
              const row = payload[0].payload as Row;
              return (
                <div className="min-w-48 rounded-lg border border-line bg-card px-3 py-2 text-sm shadow-lg">
                  <p className="mb-1 font-semibold">
                    {formatPeriod(row.period)}
                    {row.preliminary && <span className="ml-1 text-xs font-normal text-ink-3">（速報を含む）</span>}
                  </p>
                  <ul className="space-y-0.5">
                    {lines.map((line) => (
                      <li key={line.key} className="flex items-center justify-between gap-4">
                        <span className="inline-flex items-center gap-1.5 text-ink-2">
                          <span aria-hidden className="h-2.5 w-2.5 rounded-sm" style={{ background: line.color }} />
                          {line.label}
                        </span>
                        <span className="tabular font-semibold">{line.format(num(row[line.key]))}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              );
            }}
          />
          {lines.map((line) => (
            <Line
              key={line.key}
              dataKey={line.key}
              stroke={line.color}
              strokeWidth={line.width ?? 2}
              strokeDasharray={line.dashed ? "5 3" : undefined}
              dot={frequency === "annual" ? { r: 2.5 } : false}
              connectNulls={false}
              isAnimationActive={false}
            />
          ))}
        </LineChart>
      )}
    </ChartFrame>
  );
}

function Panel({
  title,
  description,
  actions,
  controls,
  children,
}: {
  title: string;
  description: React.ReactNode;
  actions?: React.ReactNode;
  controls?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className="rounded-2xl border border-line bg-card p-4 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <h3 className="text-lg font-bold">{title}</h3>
        {actions}
      </div>
      <div className="mt-1 text-sm text-ink-2">{description}</div>
      {controls && <div className="mt-3 flex flex-wrap gap-2">{controls}</div>}
      <div className="mt-4">{children}</div>
    </div>
  );
}

/** 凡例。値は線ごとの最新の値（線によって最新の期間が違うことがある） */
function Legend({ lines, rows }: { lines: LineSpec[]; rows: Row[] }) {
  return (
    <div className="mb-3 flex flex-wrap gap-x-4 gap-y-1">
      {lines.map((line) => {
        const last = [...rows].reverse().find((row) => num(row[line.key]) != null);
        return (
          <LegendChip
            key={line.key}
            color={line.color}
            label={line.label}
            value={last ? `${line.format(num(last[line.key]))}（${formatPeriod(last.period)}）` : "—"}
          />
        );
      })}
    </div>
  );
}


export function WageCompare({ series, latestMeta, sourceNotes }: CompareProps) {
  const [frequency, setFrequency] = useState<Frequency>("monthly");
  const [mode, setMode] = useState<Mode>("yoy");
  const [range, setRange] = useState<RangeKey>("10y");
  const [worker, setWorker] = useState<Worker>("all");
  const [scheduledView, setScheduledView] = useState<"amount" | "index">("amount");
  const [compareWage, setCompareWage] = useState<"total" | "scheduled">("total");
  const [cpiKind, setCpiKind] = useState<"ex_imputed" | "all">("ex_imputed");

  const workerLabel = WORKERS.find((w) => w.id === worker)?.label ?? "";
  const breakAt = BENCHMARK[frequency];
  const periodWord = frequency === "monthly" ? "年月" : "年";
  const yoyWord = frequency === "monthly" ? "前年同月比" : "前年比";

  // 1. 名目賃金と実質賃金（現金給与総額）
  const wageLines: LineSpec[] =
    mode === "index"
      ? [
          { key: "nominal", label: "名目賃金指数", color: "var(--s2)", format: fixed },
          ...(worker === "all" ? [{ key: "real", label: "実質賃金指数", color: "var(--s1)", format: fixed }] : []),
        ]
      : [
          { key: "nominal", label: `名目賃金（${yoyWord}）`, color: "var(--s2)", format: pct },
          { key: "real", label: `実質賃金（${yoyWord}）`, color: "var(--s1)", format: pct },
        ];
  const wageRows = useMemo(
    () =>
      sliceRange(
        joinPoints(
          series,
          mode === "index"
            ? { nominal: `wage.total.${worker}.index`, ...(worker === "all" ? { real: "wage.total.all.real_index" } : {}) }
            : { nominal: `wage.total.${worker}.yoy`, real: `wage.total.${worker}.real_yoy` },
          frequency
        ),
        range,
        frequency
      ),
    [series, mode, worker, frequency, range]
  );

  // 2. 所定内給与
  const scheduledIsAmount = mode === "index" && scheduledView === "amount";
  const scheduledLines: LineSpec[] = scheduledIsAmount
    ? [
        { key: "scheduled", label: "所定内給与", color: "var(--s3)", format: yen, width: 2.5 },
        { key: "total", label: "現金給与総額（賞与など込み）", color: "var(--s2)", format: yen, width: 1.2 },
      ]
    : mode === "index"
      ? [
          { key: "scheduled", label: "所定内給与指数", color: "var(--s3)", format: fixed, width: 2.5 },
          { key: "total", label: "現金給与総額指数", color: "var(--s2)", format: fixed, width: 1.2 },
        ]
      : [
          { key: "scheduled", label: `所定内給与（${yoyWord}）`, color: "var(--s3)", format: pct, width: 2.5 },
          { key: "total", label: `現金給与総額（${yoyWord}）`, color: "var(--s2)", format: pct, width: 1.2 },
        ];
  const scheduledKind = scheduledIsAmount ? "amount" : mode === "index" ? "index" : "yoy";
  const scheduledRows = useMemo(
    () =>
      sliceRange(
        joinPoints(
          series,
          { scheduled: `wage.scheduled.${worker}.${scheduledKind}`, total: `wage.total.${worker}.${scheduledKind}` },
          frequency
        ),
        range,
        frequency
      ),
    [series, worker, scheduledKind, frequency, range]
  );

  // 3. 物価と名目賃金
  const wageIndexId = `wage.${compareWage}.${worker}.index`;
  const cpiIndexId = `cpi.${cpiKind}.index`;
  const baseYears = useMemo(() => commonBaseYears(series, [wageIndexId, cpiIndexId]), [series, wageIndexId, cpiIndexId]);
  const [baseYearChoice, setBaseYear] = useState("2020");
  const baseYear = baseYears.includes(baseYearChoice) ? baseYearChoice : (baseYears[0] ?? "");
  const wageName = compareWage === "total" ? "名目賃金（現金給与総額）" : "名目賃金（所定内給与）";
  const cpiName = cpiKind === "ex_imputed" ? "物価（持家の帰属家賃を除く総合）" : "物価（総合）";
  const compareLines: LineSpec[] =
    mode === "index"
      ? [
          { key: "wage", label: `${wageName}`, color: "var(--s2)", format: fixed },
          { key: "cpi", label: cpiName, color: "var(--s7)", format: fixed, dashed: true },
        ]
      : [
          { key: "wage", label: `${wageName}・${yoyWord}`, color: "var(--s2)", format: pct },
          { key: "cpi", label: `${cpiName}・${yoyWord}`, color: "var(--s7)", format: pct, dashed: true },
        ];
  const compareRows = useMemo(() => {
    const rows =
      mode === "index"
        ? joinPoints(series, { wage: wageIndexId, cpi: cpiIndexId }, frequency, {
            wage: rebaser(series, wageIndexId, baseYear),
            cpi: rebaser(series, cpiIndexId, baseYear),
          })
        : joinPoints(series, { wage: `wage.${compareWage}.${worker}.yoy`, cpi: `cpi.${cpiKind}.yoy` }, frequency);
    // 両方の値がそろう期間だけで比べる（はじめと終わりの、片方だけの期間は表示しない）
    const both = (row: Row) => num(row.wage) != null && num(row.cpi) != null;
    const first = rows.findIndex(both);
    const last = rows.findLastIndex(both);
    return sliceRange(first < 0 ? [] : rows.slice(first, last + 1), range, frequency);
  }, [series, mode, wageIndexId, cpiIndexId, frequency, baseYear, compareWage, worker, cpiKind, range]);

  // 最新値カード（就業形態を切り替えると、そのデータになる）
  const cards = [
    { id: `wage.total.${worker}.yoy`, label: "名目賃金の前年同月比", note: "現金給与総額（賞与・残業代などを含む）" },
    { id: `wage.total.${worker}.real_yoy`, label: "実質賃金の前年同月比", note: "公式の実質賃金（持家の帰属家賃を除く総合で実質化）" },
    { id: `wage.scheduled.${worker}.yoy`, label: "所定内給与の前年同月比", note: "基本給に近い部分（残業代・賞与を除く）" },
  ].map((card) => ({ ...card, latest: latestMonthly(series, card.id), meta: latestMeta[card.id] }));

  const notesFor = (extra: string[][]) => [...extra, ...sourceNotes];
  const csvRows = (rows: Row[], lines: LineSpec[]) =>
    rows.map((row) => [formatPeriod(row.period), ...lines.map((line) => num(row[line.key])), row.preliminary ? "速報を含む" : "確報"]);
  const tableRows = (rows: Row[], lines: LineSpec[]) =>
    [...rows].reverse().map((row) => [
      `${formatPeriod(row.period)}${row.preliminary ? "（速報）" : ""}`,
      ...lines.map((line) => line.format(num(row[line.key]))),
    ]);
  const scope = `全国・調査産業計・事業所規模5人以上・${workerLabel}`;

  return (
    <div className="space-y-6">
      <div className="sticky top-0 z-10 -mx-1 flex flex-wrap gap-2 rounded-xl bg-surface/95 px-1 py-2 backdrop-blur">
        <RangeToggle value={frequency} onChange={setFrequency} options={[{ id: "monthly", label: "月次" }, { id: "annual", label: "年次" }]} />
        <RangeToggle value={mode} onChange={setMode} options={[{ id: "index", label: "指数" }, { id: "yoy", label: "前年比" }]} />
        <RangeToggle value={range} onChange={setRange} options={RANGE_OPTIONS} />
        <RangeToggle value={worker} onChange={setWorker} options={WORKERS} />
      </div>

      <section aria-labelledby="latest" className="space-y-3">
        <h2 id="latest" className="text-xl font-bold">最新の値（{workerLabel}）</h2>
        <div className="grid gap-3 sm:grid-cols-3">
          {cards.map((card) => (
            <div key={card.id} className="rounded-2xl border border-line bg-card p-4">
              <p className="text-sm font-semibold">{card.label}</p>
              <p className="tabular mt-1 text-3xl font-bold">{card.latest ? formatSigned(card.latest.value) : "—"}</p>
              {card.latest ? (
                <p className="text-sm text-ink-2">
                  {formatPeriod(card.latest.period)}分・{card.latest.preliminary ? "速報" : "確報"}
                </p>
              ) : (
                <p className="text-sm text-ink-3">公表されていません</p>
              )}
              {card.meta && <p className="mt-1 text-xs text-ink-3">{card.meta.source}・{card.meta.date}</p>}
              <p className="mt-1 text-xs text-ink-3">{card.note}</p>
            </div>
          ))}
        </div>
      </section>

      <section aria-labelledby="suii" className="space-y-4">
        <h2 id="suii" className="text-xl font-bold">賃金の推移</h2>
        <Panel
          title={mode === "index" ? "名目賃金指数と実質賃金指数（2020年平均＝100）" : `名目賃金と実質賃金の${yoyWord}`}
          description={
            <>
              現金給与総額・{workerLabel}。
              {mode === "index"
                ? worker === "all"
                  ? "どちらも厚生労働省の公表指数で、基準（2020年平均＝100）が同じなのでそのまま重ねています。"
                  : "一般労働者・パートタイム労働者の実質賃金指数は公表されていないため、名目だけを表示します。"
                : "どちらも厚生労働省の公表値です（指数から計算し直していません）。"}
              {mode === "index" && " 点線は2024年1月の断層（下の注意を参照）。"}
            </>
          }
          actions={
            <CsvButton
              filename={`wage-${mode}-${frequency}-${worker}.csv`}
              headers={[periodWord, ...wageLines.map((l) => `${l.label}${mode === "index" ? "(2020年=100)" : "(%)"}`), "区分"]}
              rows={csvRows(wageRows, wageLines)}
              notes={notesFor([["対象", scope], ["単位", mode === "index" ? "指数（2020年平均＝100）" : "%（公表の前年同月比・年は前年比）"]])}
            />
          }
        >
          <Legend lines={wageLines} rows={wageRows} />
          <Chart rows={wageRows} lines={wageLines} frequency={frequency} percent={mode === "yoy"} breakAt={mode === "index" ? breakAt : null} unit="" />
          <DataTable caption="名目賃金と実質賃金" headers={[periodWord, ...wageLines.map((l) => l.label)]} rows={tableRows(wageRows, wageLines)} />
        </Panel>

        <Panel
          title={scheduledIsAmount ? "所定内給与の金額（1人1か月平均）" : mode === "index" ? "所定内給与指数（2020年平均＝100）" : `所定内給与の${yoyWord}`}
          description={
            <>
              {workerLabel}。所定内給与は基本給に近い部分で、賞与（6・7・12月に多い）や残業代を含みません。比べのため現金給与総額も細い線で示します。
              {scheduledIsAmount && " 金額は、調査対象の入れ替えなどで年をまたぐと段差が出ることがあり、金額の差は公表の前年比と一致しないことがあります。"}
            </>
          }
          controls={
            mode === "index" ? (
              <RangeToggle value={scheduledView} onChange={setScheduledView} options={[{ id: "amount", label: "金額（円）" }, { id: "index", label: "指数" }]} />
            ) : undefined
          }
          actions={
            <CsvButton
              filename={`scheduled-${scheduledKind}-${frequency}-${worker}.csv`}
              headers={[periodWord, ...scheduledLines.map((l) => `${l.label}${scheduledIsAmount ? "(円)" : mode === "index" ? "(2020年=100)" : "(%)"}`), "区分"]}
              rows={csvRows(scheduledRows, scheduledLines)}
              notes={notesFor([["対象", scope], ["単位", scheduledIsAmount ? "円（1人1か月平均。年は月平均）" : mode === "index" ? "指数（2020年平均＝100）" : "%（公表値）"]])}
            />
          }
        >
          <Legend lines={scheduledLines} rows={scheduledRows} />
          <Chart rows={scheduledRows} lines={scheduledLines} frequency={frequency} percent={mode === "yoy"} breakAt={mode === "index" && !scheduledIsAmount ? breakAt : null} unit={scheduledIsAmount ? "円" : ""} />
          <DataTable caption="所定内給与" headers={[periodWord, ...scheduledLines.map((l) => l.label)]} rows={tableRows(scheduledRows, scheduledLines)} />
        </Panel>
      </section>

      <section aria-labelledby="hikaku" className="space-y-4">
        <h2 id="hikaku" className="text-xl font-bold">物価と賃金の比較</h2>
        <Panel
          title={mode === "index" ? `物価と名目賃金（${baseYear}年平均＝100にそろえて比較）` : `物価と名目賃金の${yoyWord}`}
          description={
            mode === "index" ? (
              <>
                賃金指数（2020年基準）と消費者物価指数（2025年基準）は基準年が違うため、両方に公式の年平均がある
                <strong className="font-semibold text-ink">{baseYear}年の平均を100</strong>
                にそろえ直しています（各月の指数 ÷ {baseYear}年の公式年平均 × 100）。賃金の線が物価の線より上にあれば、{baseYear}年より購買力が上がっています。
              </>
            ) : (
              <>賃金の伸びが物価の伸びを上回れば購買力が改善、下回れば悪化です。どちらも公表の前年比です。</>
            )
          }
          controls={
            <>
              <RangeToggle value={compareWage} onChange={setCompareWage} options={[{ id: "total", label: "現金給与総額" }, { id: "scheduled", label: "所定内給与" }]} />
              <RangeToggle value={cpiKind} onChange={setCpiKind} options={[{ id: "ex_imputed", label: "CPI 持家の帰属家賃を除く総合" }, { id: "all", label: "CPI 総合" }]} />
              {mode === "index" && baseYears.length > 0 && (
                <label className="inline-flex items-center gap-2 text-sm text-ink-2">
                  基準年
                  <select
                    value={baseYear}
                    onChange={(event) => setBaseYear(event.target.value)}
                    className="rounded-full border border-line bg-surface-2 px-3 py-1 text-ink"
                  >
                    {baseYears.map((year) => (
                      <option key={year} value={year}>
                        {year}年
                      </option>
                    ))}
                  </select>
                </label>
              )}
            </>
          }
          actions={
            <CsvButton
              filename={`wage-cpi-${mode}-${frequency}-${worker}.csv`}
              headers={[periodWord, ...compareLines.map((l) => `${l.label}${mode === "index" ? `(${baseYear}年=100)` : "(%)"}`), "区分"]}
              rows={csvRows(compareRows, compareLines)}
              notes={notesFor([
                ["対象", `${scope}／消費者物価指数は全国`],
                [
                  "計算方法",
                  mode === "index"
                    ? `各系列を${baseYear}年の公式年平均で割って100倍（賃金は2020年基準、CPIは2025年基準の公表指数）。前年比は計算し直していない`
                    : "公表の前年同月比（年は前年比）をそのまま並べたもの",
                ],
              ])}
            />
          }
        >
          <Legend lines={compareLines} rows={compareRows} />
          <Chart rows={compareRows} lines={compareLines} frequency={frequency} percent={mode === "yoy"} breakAt={mode === "index" ? breakAt : null} unit="" />
          {mode === "index" && compareWage === "total" && frequency === "monthly" && (
            <p className="mt-2 text-xs text-ink-3">月次の現金給与総額は賞与の月に大きく跳ねます。流れを見るときは「年次」か「所定内給与」がおすすめです。</p>
          )}
          <DataTable caption="物価と名目賃金" headers={[periodWord, ...compareLines.map((l) => l.label)]} rows={tableRows(compareRows, compareLines)} />
        </Panel>
      </section>
    </div>
  );
}
