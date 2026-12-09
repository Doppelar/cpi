/** 比較ページで選べる系列と、比較の計算（純粋関数） */

export type CompareMode = "yoy" | "index";

export type CompareSeries = {
  id: string;
  label: string;
  group: "物価" | "賃金" | "家計" | "労働";
  mode: CompareMode;
  /** 実質・名目の区別（ないものは null） */
  real: boolean | null;
  source: string;
};

export const COMPARE_SERIES: readonly CompareSeries[] = [
  { id: "cpi.total", label: "消費者物価指数（総合）", group: "物価", mode: "yoy", real: null, source: "総務省「消費者物価指数」全国" },
  { id: "cpi.core", label: "コアCPI（生鮮食品を除く総合）", group: "物価", mode: "yoy", real: null, source: "総務省「消費者物価指数」全国" },
  { id: "cpi.coreCore", label: "コアコアCPI（生鮮食品及びエネルギーを除く総合）", group: "物価", mode: "yoy", real: null, source: "総務省「消費者物価指数」全国" },
  { id: "cpi.food", label: "食料の物価", group: "物価", mode: "yoy", real: null, source: "総務省「消費者物価指数」全国" },
  { id: "cpi.energy", label: "エネルギーの物価", group: "物価", mode: "yoy", real: null, source: "総務省「消費者物価指数」全国" },
  { id: "wage.nominal", label: "名目賃金（現金給与総額）", group: "賃金", mode: "yoy", real: false, source: "厚生労働省「毎月勤労統計調査」" },
  { id: "wage.real", label: "実質賃金（現金給与総額）", group: "賃金", mode: "yoy", real: true, source: "厚生労働省「毎月勤労統計調査」" },
  { id: "wage.scheduled", label: "所定内給与（名目）", group: "賃金", mode: "yoy", real: false, source: "厚生労働省「毎月勤労統計調査」" },
  { id: "hours.total", label: "総実労働時間", group: "労働", mode: "yoy", real: null, source: "厚生労働省「毎月勤労統計調査」" },
  { id: "kakei.consumptionReal", label: "消費支出（実質、二人以上の世帯）", group: "家計", mode: "yoy", real: true, source: "総務省「家計調査」" },
  { id: "kakei.consumptionNominal", label: "消費支出（名目、二人以上の世帯）", group: "家計", mode: "yoy", real: false, source: "総務省「家計調査」" },
  { id: "kakei.disposableReal", label: "可処分所得（実質、勤労者世帯）", group: "家計", mode: "yoy", real: true, source: "総務省「家計調査」" },
  { id: "kakei.incomeReal", label: "実収入（実質、勤労者世帯）", group: "家計", mode: "yoy", real: true, source: "総務省「家計調査」" },
  { id: "idx.cpi.total", label: "消費者物価指数（総合）", group: "物価", mode: "index", real: null, source: "総務省「消費者物価指数」全国" },
  { id: "idx.cpi.coreCore", label: "コアコアCPI", group: "物価", mode: "index", real: null, source: "総務省「消費者物価指数」全国" },
  { id: "idx.wage.regular", label: "きまって支給する給与（名目）", group: "賃金", mode: "index", real: false, source: "厚生労働省「毎月勤労統計調査」" },
  { id: "idx.wage.scheduled", label: "所定内給与（名目）", group: "賃金", mode: "index", real: false, source: "厚生労働省「毎月勤労統計調査」" },
];

export const DEFAULT_SELECTION: Record<CompareMode, string[]> = {
  yoy: ["cpi.total", "wage.nominal", "wage.real"],
  index: ["idx.cpi.total", "idx.wage.regular"],
};

export type Point = { ym: number; value: number };

/** URL の ?s=a,b,c を、存在する系列だけ・同じ単位だけ・最大5つに */
export function parseSelection(raw: string | undefined, mode: CompareMode): string[] {
  const ids = (raw ?? "").split(",").filter((id) => COMPARE_SERIES.some((s) => s.id === id && s.mode === mode));
  const unique = [...new Set(ids)].slice(0, 5);
  return unique.length ? unique : DEFAULT_SELECTION[mode];
}

/** 年月ごとに横に並べる（どれか1つでも値がある月。ない値は null） */
export function alignSeries(data: Record<string, Point[]>, ids: readonly string[]) {
  const months = new Set<number>();
  for (const id of ids) for (const point of data[id] ?? []) months.add(point.ym);
  const lookup = Object.fromEntries(ids.map((id) => [id, new Map((data[id] ?? []).map((p) => [p.ym, p.value]))]));
  return [...months]
    .sort((a, b) => a - b)
    .map((ym) => {
      const row: Record<string, number | null> = { ym };
      for (const id of ids) row[id] = lookup[id].get(ym) ?? null;
      return row;
    });
}

/**
 * 2つの系列の相関係数（ピアソン）。両方に値がある月だけを使う。
 * サンプルが3未満、またはどちらかが一定なら null。
 */
export function correlation(a: Point[], b: Point[]) {
  const right = new Map(b.map((p) => [p.ym, p.value]));
  const pairs = a.filter((p) => right.has(p.ym)).map((p) => ({ ym: p.ym, x: p.value, y: right.get(p.ym) as number }));
  const n = pairs.length;
  if (n < 3) return { r: null, n, from: pairs[0]?.ym ?? null, to: pairs[n - 1]?.ym ?? null, pairs };
  const mean = (values: number[]) => values.reduce((s, v) => s + v, 0) / values.length;
  const mx = mean(pairs.map((p) => p.x));
  const my = mean(pairs.map((p) => p.y));
  let sxy = 0;
  let sxx = 0;
  let syy = 0;
  for (const p of pairs) {
    sxy += (p.x - mx) * (p.y - my);
    sxx += (p.x - mx) ** 2;
    syy += (p.y - my) ** 2;
  }
  const r = sxx === 0 || syy === 0 ? null : sxy / Math.sqrt(sxx * syy);
  return { r: r == null ? null : Math.round(r * 100) / 100, n, from: pairs[0].ym, to: pairs[n - 1].ym, pairs };
}

/** 相関係数の目安の言葉（因果関係ではない） */
export function correlationWord(r: number | null): string {
  if (r == null) return "計算できません";
  const a = Math.abs(r);
  const strength = a >= 0.7 ? "強い" : a >= 0.4 ? "中程度の" : a >= 0.2 ? "弱い" : "ほとんどない";
  if (strength === "ほとんどない") return "相関はほとんどありません";
  return `${strength}${r > 0 ? "正" : "負"}の相関`;
}

/**
 * 基準の違う指数を、選んだ系列すべてに値がある最初の月を 100 として揃え直す。
 * 揃えられない（共通の月がない）ときは null。
 */
export function rebaseToCommonStart(data: Record<string, Point[]>, ids: readonly string[]) {
  const sets = ids.map((id) => new Set((data[id] ?? []).map((p) => p.ym)));
  if (sets.length === 0) return null;
  const common = [...sets[0]].filter((ym) => sets.every((set) => set.has(ym))).sort((a, b) => a - b);
  const baseYm = common[0];
  if (baseYm == null) return null;
  const rebased: Record<string, Point[]> = {};
  for (const id of ids) {
    const base = (data[id] ?? []).find((p) => p.ym === baseYm)?.value;
    if (!base) return null;
    rebased[id] = (data[id] ?? [])
      .filter((p) => p.ym >= baseYm)
      .map((p) => ({ ym: p.ym, value: Math.round((p.value / base) * 1000) / 10 }));
  }
  return { baseYm, data: rebased };
}
