/**
 * 小売価格の可視化ページ（/kouri）で使う計算（外部に依存しない関数）。
 */
import type { RetailArea, RetailPoint } from "./parse";
import { addMonths, type ConditionBreak, segmentOf, unitBreaks } from "./reflection";

export type KouriRange = "1y" | "3y" | "10y" | "all";

export const KOURI_RANGES: readonly { id: KouriRange; label: string }[] = [
  { id: "1y", label: "1年" },
  { id: "3y", label: "3年" },
  { id: "10y", label: "10年" },
  { id: "all", label: "全期間" },
];

/** 期間の最初の月（最新月を含めて12・36・120か月） */
export function rangeStart(latestYm: number, range: KouriRange): number | null {
  const months = { "1y": 12, "3y": 36, "10y": 120, all: null }[range];
  return months == null ? null : addMonths(latestYm, -(months - 1));
}

export function valueAt(points: readonly RetailPoint[], ym: number): number | null {
  return points.find((point) => point.ym === ym)?.value ?? null;
}

/** 値のある最新の月（全都市を通して） */
export function latestYmOf(series: Record<string, readonly RetailPoint[]>): number | null {
  let latest: number | null = null;
  for (const points of Object.values(series)) {
    for (const point of points) {
      if (point.value != null && (latest == null || point.ym > latest)) latest = point.ym;
    }
  }
  return latest;
}

/**
 * 前年同月比(%)。1年前と調査の条件（銘柄・単位）が同じときだけ出す。
 */
export function yearOverYear(points: readonly RetailPoint[], ym: number, breaks: readonly ConditionBreak[]): number | null {
  const now = valueAt(points, ym);
  const before = valueAt(points, addMonths(ym, -12));
  if (now == null || before == null || before === 0) return null;
  const all = [...breaks, ...unitBreaks(points)];
  if (segmentOf(ym, all) !== segmentOf(addMonths(ym, -12), all)) return null;
  return ((now - before) / before) * 100;
}

export type RankRow = { code: string; name: string; value: number; yoy: number | null };

/** その月の都市別価格（高い順）。値のない都市は除く */
export function rankAreas(
  series: Record<string, readonly RetailPoint[]>,
  areas: readonly RetailArea[],
  ym: number,
  breaks: readonly ConditionBreak[]
): RankRow[] {
  const rows: RankRow[] = [];
  for (const area of areas) {
    const points = series[area.code];
    if (!points) continue;
    const value = valueAt(points, ym);
    if (value == null) continue;
    rows.push({ code: area.code, name: area.name, value, yoy: yearOverYear(points, ym, breaks) });
  }
  return rows.sort((a, b) => b.value - a.value || a.code.localeCompare(b.code));
}

export function median(values: readonly number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

export type KouriChartRow = { ym: number } & Record<string, number | null>;

/** 選んだ都市の価格を月ごとの行にする（from〜to。値のない月は null） */
export function chartRows(
  selected: readonly { code: string; points: readonly RetailPoint[] }[],
  from: number | null,
  to: number
): KouriChartRow[] {
  const months = new Set<number>();
  for (const { points } of selected) {
    for (const point of points) if ((from == null || point.ym >= from) && point.ym <= to) months.add(point.ym);
  }
  return [...months]
    .sort((a, b) => a - b)
    .map((ym) => {
      const row: KouriChartRow = { ym } as KouriChartRow;
      for (const { code, points } of selected) row[code] = valueAt(points, ym);
      return row;
    });
}

/** "13100,27100" → 地域コードの配列（知らないコード・重なりは除き、最大 max 件） */
export function parseAreaList(value: string | undefined, areas: readonly RetailArea[], max = 5): string[] {
  const known = new Set(areas.map((area) => area.code));
  const codes: string[] = [];
  for (const code of (value ?? "").split(",")) {
    const trimmed = code.trim();
    if (known.has(trimmed) && !codes.includes(trimmed)) codes.push(trimmed);
    if (codes.length >= max) break;
  }
  return codes;
}
