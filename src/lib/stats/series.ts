/** stat_values の値を、グラフ用の月次系列に変える（純粋関数） */
import { periodToYm } from "./period";

type Value = { indicator: string; period: string; dimension: string; value: number };

export function monthlySeries(values: readonly Value[], indicator: string, dimension = ""): { ym: number; value: number }[] {
  return values
    .filter((v) => v.indicator === indicator && v.dimension === dimension)
    .map((v) => ({ ym: periodToYm(v.period) ?? 0, value: v.value }))
    .filter((p) => p.ym > 0)
    .sort((a, b) => a.ym - b.ym);
}

/** 最新・前月・前年同月の値 */
export function latestWithChanges(points: readonly { ym: number; value: number }[]) {
  const last = points[points.length - 1];
  if (!last) return null;
  const byYm = new Map(points.map((p) => [p.ym, p.value]));
  const prevMonth = points.length > 1 ? points[points.length - 2] : null;
  const yearAgo = byYm.get(last.ym - 100) ?? null;
  return { ym: last.ym, value: last.value, previous: prevMonth?.value ?? null, yearAgo };
}

/** 2つの系列の比（例：非正規 ÷（正規＋非正規））。両方そろう月だけ */
export function shareSeries(
  part: readonly { ym: number; value: number }[],
  other: readonly { ym: number; value: number }[]
): { ym: number; value: number }[] {
  const others = new Map(other.map((p) => [p.ym, p.value]));
  return part
    .filter((p) => others.has(p.ym) && p.value + (others.get(p.ym) as number) > 0)
    .map((p) => ({ ym: p.ym, value: Math.round((p.value / (p.value + (others.get(p.ym) as number))) * 1000) / 10 }));
}
