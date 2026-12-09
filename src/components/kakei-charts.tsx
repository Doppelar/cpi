"use client";

import {
  Bar,
  BarChart,
  CartesianGrid,
  ComposedChart,
  Line,
  LineChart,
  ReferenceLine,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { formatMonth, formatMonthShort } from "@/lib/cpi/areas";
import { formatSigned } from "@/lib/cpi/chart-data";
import { formatYen, type KakeiChartRow } from "@/lib/kakei/chart-data";
import { ChartFrame } from "./chart-frame";
import { LegendChip, TooltipBox } from "./chart-parts";
import { KakeiIncomeNote, KakeiYoyNote } from "./easy-notes";
import { DataTable } from "./trend-charts";

const INCOME_SERIES = [
  { key: "incomeReal", label: "実収入", color: "var(--s1)" },
  { key: "disposableReal", label: "可処分所得（手取り）", color: "var(--s3)" },
  { key: "workerConsumptionReal", label: "消費支出", color: "var(--s2)" },
] as const;

function Card({
  title,
  description,
  children,
}: {
  title: string;
  description: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className="rounded-2xl border border-line bg-card p-4 sm:p-6">
      <h3 className="text-lg font-bold">{title}</h3>
      <p className="mt-1 text-sm text-ink-2">{description}</p>
      <div className="mt-4">{children}</div>
    </div>
  );
}

const percentTick = (value: number) => `${value}%`;
const manYen = (value: number) => `${Math.round(value / 10000)}万`;

export function KakeiCharts({ rows }: { rows: KakeiChartRow[] }) {
  const latest = rows[rows.length - 1];
  if (!latest) return null;
  const xAxis = (
    <XAxis
      dataKey="ym"
      tickFormatter={formatMonthShort}
      tickLine={false}
      axisLine={{ stroke: "var(--axis)" }}
      minTickGap={20}
      interval="preserveStartEnd"
    />
  );
  const reversed = [...rows].reverse();
  const hasMa3 = rows.some((row) => row.realMa3 != null);
  const saRows = rows.filter((row) => row.saIndex != null);
  const latestSa = saRows[saRows.length - 1];

  return (
    <section className="space-y-4">
      <div>
        <h2 className="text-xl font-bold">生活費の推移</h2>
        <p className="text-sm text-ink-2">
          二人以上の世帯の1世帯あたり1か月の数字です（{formatMonth(rows[0].ym)}〜{formatMonth(latest.ym)}）。
        </p>
      </div>

      <Card
        title="消費支出の前年同月比（実質・名目）"
        description="実質は物価の上がり分を除いた「買った量」の変化、名目は「使った金額」の変化です。2つの差が、おおよその物価の上がり分です。"
      >
        <div className="mb-4">
          <KakeiYoyNote />
        </div>
        <div className="mb-3 flex flex-wrap gap-x-4 gap-y-1">
          <LegendChip color="var(--s1)" label="実質" value={formatSigned(latest.realYoy)} shape="square" />
          <LegendChip color="var(--s2)" label="名目" value={formatSigned(latest.nominalYoy)} />
          {hasMa3 && (
            <LegendChip color="var(--text-primary)" label="実質の3か月後方移動平均" value={formatSigned(latest.realMa3)} />
          )}
        </div>
        <ChartFrame className="h-64 sm:h-80">
          {({ width, height }) => (
            <ComposedChart
              width={width}
              height={height}
              data={rows}
              margin={{ top: 8, right: 12, bottom: 0, left: 0 }}
            >
              <CartesianGrid vertical={false} stroke="var(--grid)" />
              {xAxis}
              <YAxis tickFormatter={percentTick} tickLine={false} axisLine={false} width={44} />
              <ReferenceLine y={0} stroke="var(--axis)" />
              <Tooltip
                cursor={{ fill: "var(--surface-2)" }}
                content={({ active, payload, label }) => {
                  if (!active || !payload?.length) return null;
                  const row = payload[0].payload as KakeiChartRow;
                  return (
                    <TooltipBox
                      ym={Number(label)}
                      rows={[
                        { color: "var(--s1)", label: "実質", value: formatSigned(row.realYoy), strong: true },
                        { color: "var(--s2)", label: "名目", value: formatSigned(row.nominalYoy) },
                        ...(row.realMa3 != null
                          ? [{ color: "var(--text-primary)", label: "3か月平均（実質）", value: formatSigned(row.realMa3) }]
                          : []),
                        { color: "transparent", label: "消費支出", value: formatYen(row.consumption) },
                      ]}
                    />
                  );
                }}
              />
              <Bar dataKey="realYoy" fill="var(--s1)" radius={2} isAnimationActive={false} />
              <Line
                type="linear"
                dataKey="nominalYoy"
                stroke="var(--s2)"
                strokeWidth={2}
                dot={{ r: 2.5, fill: "var(--s2)", strokeWidth: 0 }}
                activeDot={{ r: 5, stroke: "var(--card)", strokeWidth: 2 }}
                isAnimationActive={false}
              />
              {hasMa3 && (
                <Line
                  type="linear"
                  dataKey="realMa3"
                  stroke="var(--text-primary)"
                  strokeWidth={1.5}
                  strokeDasharray="5 4"
                  dot={false}
                  activeDot={{ r: 4, stroke: "var(--card)", strokeWidth: 2 }}
                  connectNulls
                  isAnimationActive={false}
                />
              )}
            </ComposedChart>
          )}
        </ChartFrame>
        <DataTable
          caption="消費支出の前年同月比"
          headers={["年月", "消費支出", "実質", "名目"]}
          rows={reversed.map((row) => [
            formatMonth(row.ym),
            formatYen(row.consumption),
            formatSigned(row.realYoy),
            formatSigned(row.nominalYoy),
          ])}
        />
      </Card>

      <Card
        title="消費支出の金額"
        description="1世帯が1か月に生活に使ったお金です。12月（年末）や3月（新生活）は多く、2月や6月は少なくなりやすい、という季節の動きがあります。"
      >
        <ChartFrame className="h-56 sm:h-64">
          {({ width, height }) => (
            <BarChart
              width={width}
              height={height}
              data={rows}
              margin={{ top: 8, right: 12, bottom: 0, left: 0 }}
            >
              <CartesianGrid vertical={false} stroke="var(--grid)" />
              {xAxis}
              <YAxis
                domain={[0, "auto"]}
                tickFormatter={manYen}
                tickLine={false}
                axisLine={false}
                width={44}
              />
              <Tooltip
                cursor={{ fill: "var(--surface-2)" }}
                content={({ active, payload, label }) =>
                  active && payload?.length ? (
                    <TooltipBox
                      ym={Number(label)}
                      rows={[
                        {
                          color: "var(--s1)",
                          label: "消費支出",
                          value: formatYen((payload[0].payload as KakeiChartRow).consumption),
                          strong: true,
                        },
                      ]}
                    />
                  ) : null
                }
              />
              <Bar dataKey="consumption" fill="var(--s1)" radius={[3, 3, 0, 0]} isAnimationActive={false} />
            </BarChart>
          )}
        </ChartFrame>
      </Card>

      {latestSa && (
        <Card
          title="消費支出（季節調整済実質指数）"
          description="物価の上がり分と、12月に増える・2月に減るといった季節の動きを取り除いた指数です（2025年＝100）。前の月と比べて増えたか減ったかを見られます。"
        >
          <div className="mb-3 flex flex-wrap gap-x-4 gap-y-1">
            <LegendChip color="var(--s1)" label="季節調整済実質指数" value={latestSa.saIndex?.toFixed(1)} />
            <LegendChip color="transparent" label="前月比" value={formatSigned(latestSa.saMom)} />
          </div>
          <ChartFrame className="h-56 sm:h-64">
            {({ width, height }) => (
              <LineChart
                width={width}
                height={height}
                data={saRows}
                margin={{ top: 8, right: 12, bottom: 0, left: 0 }}
              >
                <CartesianGrid vertical={false} stroke="var(--grid)" />
                {xAxis}
                <YAxis domain={["auto", "auto"]} tickLine={false} axisLine={false} width={40} />
                <ReferenceLine y={100} stroke="var(--text-muted)" strokeDasharray="4 4" />
                <Tooltip
                  cursor={{ stroke: "var(--axis)", strokeWidth: 1 }}
                  content={({ active, payload, label }) => {
                    if (!active || !payload?.length) return null;
                    const row = payload[0].payload as KakeiChartRow;
                    return (
                      <TooltipBox
                        ym={Number(label)}
                        rows={[
                          { color: "var(--s1)", label: "季節調整済実質指数", value: row.saIndex?.toFixed(1) ?? "—", strong: true },
                          { color: "transparent", label: "前月比", value: formatSigned(row.saMom) },
                        ]}
                      />
                    );
                  }}
                />
                <Line
                  type="linear"
                  dataKey="saIndex"
                  stroke="var(--s1)"
                  strokeWidth={2.5}
                  dot={{ r: 3, fill: "var(--s1)", strokeWidth: 0 }}
                  activeDot={{ r: 5, stroke: "var(--card)", strokeWidth: 2 }}
                  isAnimationActive={false}
                />
              </LineChart>
            )}
          </ChartFrame>
          <p className="mt-2 text-xs text-ink-3">
            統計局の「家計調査報告」（PDF）に載っている直近13か月分です。季節調整値は毎年1月分の公表時に、過去にさかのぼって改定されます。
          </p>
          <DataTable
            caption="消費支出（季節調整済実質指数）"
            headers={["年月", "季節調整済実質指数", "前月比"]}
            rows={[...saRows].reverse().map((row) => [
              formatMonth(row.ym),
              row.saIndex?.toFixed(1) ?? "—",
              formatSigned(row.saMom),
            ])}
          />
        </Card>
      )}

      <Card
        title="働く世帯の収入と手取り（実質の前年同月比）"
        description="二人以上の世帯のうち、世帯主が会社などに勤めている「勤労者世帯」の数字です。物価の上がり分を除いた実質で比べています。"
      >
        <div className="mb-4">
          <KakeiIncomeNote />
        </div>
        <div className="mb-3 flex flex-wrap gap-x-4 gap-y-1">
          {INCOME_SERIES.map((series) => (
            <LegendChip
              key={series.key}
              color={series.color}
              label={series.label}
              value={formatSigned(latest[series.key])}
            />
          ))}
        </div>
        <ChartFrame className="h-64 sm:h-72">
          {({ width, height }) => (
            <LineChart
              width={width}
              height={height}
              data={rows}
              margin={{ top: 8, right: 12, bottom: 0, left: 0 }}
            >
              <CartesianGrid vertical={false} stroke="var(--grid)" />
              {xAxis}
              <YAxis tickFormatter={percentTick} tickLine={false} axisLine={false} width={44} />
              <ReferenceLine y={0} stroke="var(--axis)" />
              <Tooltip
                cursor={{ stroke: "var(--axis)", strokeWidth: 1 }}
                content={({ active, payload, label }) => {
                  if (!active || !payload?.length) return null;
                  const row = payload[0].payload as KakeiChartRow;
                  return (
                    <TooltipBox
                      ym={Number(label)}
                      rows={[
                        ...INCOME_SERIES.map((series) => ({
                          color: series.color,
                          label: series.label,
                          value: formatSigned(row[series.key]),
                          strong: series.key === "incomeReal",
                        })),
                        {
                          color: "transparent",
                          label: "平均消費性向",
                          value: row.propensity == null ? "—" : `${row.propensity.toFixed(1)}%`,
                        },
                      ]}
                    />
                  );
                }}
              />
              {INCOME_SERIES.map((series) => (
                <Line
                  key={series.key}
                  type="linear"
                  dataKey={series.key}
                  stroke={series.color}
                  strokeWidth={series.key === "incomeReal" ? 2.5 : 1.75}
                  dot={false}
                  activeDot={{ r: 5, stroke: "var(--card)", strokeWidth: 2 }}
                  connectNulls
                  isAnimationActive={false}
                />
              ))}
            </LineChart>
          )}
        </ChartFrame>
        <DataTable
          caption="勤労者世帯の収入と支出"
          headers={["年月", "実収入（実質）", "可処分所得（実質）", "消費支出（実質）", "平均消費性向"]}
          rows={reversed.map((row) => [
            formatMonth(row.ym),
            formatSigned(row.incomeReal),
            formatSigned(row.disposableReal),
            formatSigned(row.workerConsumptionReal),
            row.propensity == null ? "—" : `${row.propensity.toFixed(1)}%`,
          ])}
        />
      </Card>
    </section>
  );
}
