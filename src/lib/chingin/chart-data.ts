/** 賃金・労働時間のグラフと表に渡す形への変換（純粋関数） */
import { periodToYm } from "../stats/period";

export type SimpleValue = {
  indicator: string;
  period: string;
  dimension: string;
  value: number;
  status: "preliminary" | "final";
};

/** 指標ID → 月（ym）→ 値。内訳（産業など）のない値だけ */
export function monthlyMap(values: readonly SimpleValue[]): Map<string, Map<number, SimpleValue>> {
  const map = new Map<string, Map<number, SimpleValue>>();
  for (const value of values) {
    if (value.dimension !== "") continue;
    const ym = periodToYm(value.period);
    if (ym == null) continue;
    const series = map.get(value.indicator) ?? new Map<number, SimpleValue>();
    series.set(ym, value);
    map.set(value.indicator, series);
  }
  return map;
}

export type SeriesRow = { ym: number } & Record<string, number | null | boolean>;

/**
 * いくつかの指標を年月ごとに並べる（古い順）。
 * どれか1つでも値がある月だけを残し、ない値は null（0 にしない）。
 */
export function joinSeries(
  map: Map<string, Map<number, SimpleValue>>,
  columns: Record<string, string>
): SeriesRow[] {
  const months = new Set<number>();
  for (const id of Object.values(columns)) {
    for (const ym of map.get(id)?.keys() ?? []) months.add(ym);
  }
  return [...months]
    .sort((a, b) => a - b)
    .map((ym) => {
      const row: SeriesRow = { ym, preliminary: false };
      for (const [key, id] of Object.entries(columns)) {
        const value = map.get(id)?.get(ym);
        row[key] = value?.value ?? null;
        if (value?.status === "preliminary") row.preliminary = true;
      }
      return row;
    });
}

/** 最新の月と、その前の月の値 */
export function latestPair(series: Map<number, SimpleValue> | undefined) {
  if (!series || series.size === 0) return null;
  const months = [...series.keys()].sort((a, b) => a - b);
  const latest = series.get(months[months.length - 1]) as SimpleValue;
  const previous = months.length > 1 ? (series.get(months[months.length - 2]) ?? null) : null;
  return { ym: months[months.length - 1], latest, previous };
}

/** 実質前年比が続けてマイナス（プラス）の月数 */
export function signStreak(values: readonly (number | null)[]): { sign: -1 | 1; months: number } | null {
  const last = values[values.length - 1];
  if (last == null || last === 0) return null;
  const sign = last < 0 ? -1 : 1;
  let months = 0;
  for (let i = values.length - 1; i >= 0; i--) {
    const value = values[i];
    if (value == null || Math.sign(value) !== sign) break;
    months++;
  }
  return { sign, months };
}

/** 産業別の値（最新月） */
export function industryRows(
  values: readonly SimpleValue[],
  indicator: string,
  yoyIndicator: string | null,
  period: string
) {
  const pick = (id: string) =>
    new Map(values.filter((v) => v.indicator === id && v.period === period && v.dimension !== "").map((v) => [v.dimension, v.value]));
  const amounts = pick(indicator);
  const yoys = yoyIndicator ? pick(yoyIndicator) : new Map<string, number>();
  return [...amounts.entries()]
    .map(([industry, value]) => ({ industry, value, yoy: yoys.get(industry) ?? null }))
    .sort((a, b) => b.value - a.value);
}

/** CSV の1セル（カンマ・改行・引用符を含むときは引用符で囲む） */
export function csvCell(value: string | number | null | undefined): string {
  if (value == null) return "";
  const text = String(value);
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function toCsv(headers: readonly string[], rows: readonly (readonly (string | number | null)[])[]): string {
  return [headers, ...rows].map((row) => row.map(csvCell).join(",")).join("\n");
}
