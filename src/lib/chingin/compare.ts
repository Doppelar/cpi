/**
 * 「賃金の推移」と「物価と賃金の比較」の表示用の計算（純粋関数）。
 * - 前年比は、公表値（前年同月比・年は前年比）だけを使い、指数から計算し直さない。
 * - 指数どうしを重ねるときは、両方に公式の年平均がある年を基準（=100）にそろえる。
 * - 欠測は null のまま（0 にしない）。
 */

/** [期間, 値, 速報なら1] 期間は "2026-09"（月）か "2025"（年） */
export type Point = [string, number, 0 | 1];
export type SeriesSet = Record<string, Point[]>;

export type Frequency = "monthly" | "annual";
export type RangeKey = "5y" | "10y" | "all";

export const isMonthly = (period: string) => /^\d{4}-\d{2}$/.test(period);
export const isAnnual = (period: string) => /^\d{4}$/.test(period);

/** 頻度に合う点だけ */
export function pointsOf(set: SeriesSet, id: string, frequency: Frequency): Point[] {
  const test = frequency === "monthly" ? isMonthly : isAnnual;
  return (set[id] ?? []).filter(([period]) => test(period));
}

export type Row = { period: string; preliminary: boolean } & Record<string, number | null | string | boolean>;

/**
 * いくつかの系列を期間ごとに並べる（古い順）。どれか1つでも値がある期間を残し、ない値は null。
 * transform で列ごとに値を変換できる（基準をそろえるときなど）。
 */
export function joinPoints(
  set: SeriesSet,
  columns: Record<string, string>,
  frequency: Frequency,
  transform: Record<string, ((value: number, period: string) => number | null) | undefined> = {}
): Row[] {
  const byPeriod = new Map<string, Row>();
  for (const [column, id] of Object.entries(columns)) {
    for (const [period, raw, preliminary] of pointsOf(set, id, frequency)) {
      const value = transform[column] ? transform[column](raw, period) : raw;
      const row = byPeriod.get(period) ?? ({ period, preliminary: false } as Row);
      row[column] = value;
      if (preliminary) row.preliminary = true;
      byPeriod.set(period, row);
    }
  }
  const rows = [...byPeriod.values()].sort((a, b) => a.period.localeCompare(b.period));
  for (const row of rows) {
    for (const column of Object.keys(columns)) if (!(column in row)) row[column] = null;
  }
  return rows;
}

/** 表示する期間（直近5年・10年・全期間）。月次は最新月から数えて 60/120 か月、年次は 5/10 年 */
export function sliceRange(rows: Row[], range: RangeKey, frequency: Frequency): Row[] {
  if (range === "all" || rows.length === 0) return rows;
  const years = range === "5y" ? 5 : 10;
  const last = rows[rows.length - 1].period;
  if (frequency === "annual") {
    const start = String(Number(last) - years + 1);
    return rows.filter((row) => row.period >= start);
  }
  const [y, m] = last.split("-").map(Number);
  const total = y * 12 + (m - 1) - (years * 12 - 1);
  const start = `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, "0")}`;
  return rows.filter((row) => row.period >= start);
}

/** 両方の系列に公式の年平均がある年（基準年の候補）。新しい順 */
export function commonBaseYears(set: SeriesSet, ids: readonly string[]): string[] {
  const yearSets = ids.map((id) => new Set(pointsOf(set, id, "annual").map(([period]) => period)));
  const [first, ...rest] = yearSets;
  if (!first) return [];
  return [...first].filter((year) => rest.every((years) => years.has(year))).sort().reverse();
}

/** 基準年の年平均を100にした値にする関数（年平均がなければ null を返す関数） */
export function rebaser(set: SeriesSet, id: string, baseYear: string): (value: number) => number | null {
  const base = pointsOf(set, id, "annual").find(([period]) => period === baseYear)?.[1];
  if (base == null || base === 0) return () => null;
  return (value) => Math.round((value / base) * 1000) / 10;
}

/** 最新の月の値（公表値） */
export function latestMonthly(set: SeriesSet, id: string): { period: string; value: number; preliminary: boolean } | null {
  const points = pointsOf(set, id, "monthly");
  const last = points[points.length - 1];
  return last ? { period: last[0], value: last[1], preliminary: last[2] === 1 } : null;
}

/** "2026-09" → "2026年9月"、"2025" → "2025年" */
export function formatPeriod(period: string): string {
  if (isAnnual(period)) return `${period}年`;
  const [y, m] = period.split("-");
  return `${y}年${Number(m)}月`;
}

/** グラフの目盛り "26/09" / "2025" */
export function formatPeriodShort(period: string): string {
  if (isAnnual(period)) return period;
  const [y, m] = period.split("-");
  return `${y.slice(2)}/${m}`;
}
