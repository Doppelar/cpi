/** 比較ページで選べる系列と、比較の計算（純粋関数） */

/** yoy：前年同月比（%）、index：指数化（共通の最初の月=100）、rate：水準（%） */
export type CompareMode = "yoy" | "index" | "rate";

export const COMPARE_GROUPS = ["物価", "賃金", "家計", "雇用", "景気・GDP", "金融"] as const;
export type CompareGroup = (typeof COMPARE_GROUPS)[number];

export type CompareSeries = {
  id: string;
  label: string;
  group: CompareGroup;
  mode: CompareMode;
  /** 実質・名目の区別（ないものは null） */
  real: boolean | null;
  source: string;
  /** 四半期の系列（期末の月に値を置く） */
  quarterly?: boolean;
  /** 公表値ではなく、このサイトで計算した値 */
  computed?: boolean;
};

const CPI = "総務省「消費者物価指数」全国";
const MAIKIN = "厚生労働省「毎月勤労統計調査」";
const KAKEI = "総務省「家計調査」";
const LFS = "総務省「労働力調査」";
const QE = "内閣府「四半期別GDP速報」";
const BOJ = "日本銀行「時系列統計データ」";
const FOF = "日本銀行「資金循環統計」";
const MOF = "財務省「国債金利情報」";
const KEIKI = "内閣府「景気動向指数」";

export const COMPARE_SERIES: readonly CompareSeries[] = [
  // 前年同月比（%）
  { id: "cpi.total", label: "消費者物価指数（総合）", group: "物価", mode: "yoy", real: null, source: CPI },
  { id: "cpi.core", label: "コアCPI（生鮮食品を除く総合）", group: "物価", mode: "yoy", real: null, source: CPI },
  { id: "cpi.coreCore", label: "コアコアCPI（生鮮食品及びエネルギーを除く総合）", group: "物価", mode: "yoy", real: null, source: CPI },
  { id: "cpi.food", label: "食料の物価", group: "物価", mode: "yoy", real: null, source: CPI },
  { id: "cpi.energy", label: "エネルギーの物価", group: "物価", mode: "yoy", real: null, source: CPI },
  { id: "gdp.deflator", label: "GDPデフレーター", group: "物価", mode: "yoy", real: null, source: QE, quarterly: true },
  { id: "wage.nominal", label: "名目賃金（現金給与総額）", group: "賃金", mode: "yoy", real: false, source: MAIKIN },
  { id: "wage.real", label: "実質賃金（現金給与総額）", group: "賃金", mode: "yoy", real: true, source: MAIKIN },
  { id: "wage.scheduled", label: "所定内給与（名目）", group: "賃金", mode: "yoy", real: false, source: MAIKIN },
  { id: "hours.total", label: "総実労働時間", group: "雇用", mode: "yoy", real: null, source: MAIKIN },
  { id: "labor.employed", label: "就業者数", group: "雇用", mode: "yoy", real: null, source: LFS, computed: true },
  { id: "labor.employees", label: "雇用者数", group: "雇用", mode: "yoy", real: null, source: LFS, computed: true },
  { id: "kakei.consumptionReal", label: "消費支出（実質、二人以上の世帯）", group: "家計", mode: "yoy", real: true, source: KAKEI },
  { id: "kakei.consumptionNominal", label: "消費支出（名目、二人以上の世帯）", group: "家計", mode: "yoy", real: false, source: KAKEI },
  { id: "kakei.disposableReal", label: "可処分所得（実質、勤労者世帯）", group: "家計", mode: "yoy", real: true, source: KAKEI },
  { id: "kakei.incomeReal", label: "実収入（実質、勤労者世帯）", group: "家計", mode: "yoy", real: true, source: KAKEI },
  { id: "gdp.realYoy", label: "実質GDP（前年同期比）", group: "景気・GDP", mode: "yoy", real: true, source: QE, quarterly: true },
  { id: "gdp.nominalYoy", label: "名目GDP（前年同期比）", group: "景気・GDP", mode: "yoy", real: false, source: QE, quarterly: true },
  { id: "fin.mbYoy", label: "マネタリーベース", group: "金融", mode: "yoy", real: null, source: BOJ },
  { id: "fin.m2Yoy", label: "マネーストックM2", group: "金融", mode: "yoy", real: null, source: BOJ },
  { id: "fin.m3Yoy", label: "マネーストックM3", group: "金融", mode: "yoy", real: null, source: BOJ },
  { id: "fin.loansYoy", label: "銀行貸出", group: "金融", mode: "yoy", real: null, source: BOJ },
  { id: "fin.usdjpyYoy", label: "ドル円（上がると円安）", group: "金融", mode: "yoy", real: null, source: BOJ, computed: true },
  { id: "fin.equityYoy", label: "上場株式の時価", group: "金融", mode: "yoy", real: null, source: FOF, quarterly: true, computed: true },
  // 指数の動き（共通の最初の月=100）
  { id: "idx.cpi.total", label: "消費者物価指数（総合）", group: "物価", mode: "index", real: null, source: CPI },
  { id: "idx.cpi.coreCore", label: "コアコアCPI", group: "物価", mode: "index", real: null, source: CPI },
  { id: "idx.wage.regular", label: "きまって支給する給与（名目）", group: "賃金", mode: "index", real: false, source: MAIKIN },
  { id: "idx.wage.scheduled", label: "所定内給与（名目）", group: "賃金", mode: "index", real: false, source: MAIKIN },
  { id: "idx.labor.employed", label: "就業者数", group: "雇用", mode: "index", real: null, source: LFS },
  { id: "idx.labor.employees", label: "雇用者数", group: "雇用", mode: "index", real: null, source: LFS },
  { id: "idx.gdp.real", label: "実質GDP", group: "景気・GDP", mode: "index", real: true, source: QE, quarterly: true },
  { id: "idx.gdp.nominal", label: "名目GDP", group: "景気・GDP", mode: "index", real: false, source: QE, quarterly: true },
  { id: "idx.ci.coincident", label: "景気動向指数 CI一致指数", group: "景気・GDP", mode: "index", real: null, source: KEIKI },
  { id: "idx.ci.leading", label: "景気動向指数 CI先行指数", group: "景気・GDP", mode: "index", real: null, source: KEIKI },
  { id: "idx.fin.mb", label: "マネタリーベース", group: "金融", mode: "index", real: null, source: BOJ },
  { id: "idx.fin.m2", label: "マネーストックM2", group: "金融", mode: "index", real: null, source: BOJ },
  { id: "idx.fin.m3", label: "マネーストックM3", group: "金融", mode: "index", real: null, source: BOJ },
  { id: "idx.fin.loans", label: "銀行貸出", group: "金融", mode: "index", real: null, source: BOJ },
  { id: "idx.fin.equity", label: "上場株式の時価", group: "金融", mode: "index", real: null, source: FOF, quarterly: true },
  { id: "idx.fin.usdjpy", label: "ドル円（上がると円安）", group: "金融", mode: "index", real: null, source: BOJ },
  { id: "idx.fin.reer", label: "実質実効為替レート", group: "金融", mode: "index", real: null, source: BOJ },
  // 水準（%）
  { id: "rate.cpi.total", label: "消費者物価指数（総合、前年同月比）", group: "物価", mode: "rate", real: null, source: CPI },
  { id: "rate.cpi.core", label: "コアCPI（前年同月比）", group: "物価", mode: "rate", real: null, source: CPI },
  { id: "rate.unemployment", label: "完全失業率", group: "雇用", mode: "rate", real: null, source: LFS },
  { id: "rate.call", label: "無担保コール翌日物（月平均）", group: "金融", mode: "rate", real: null, source: BOJ, computed: true },
  { id: "rate.jgb2", label: "国債2年（月平均）", group: "金融", mode: "rate", real: null, source: MOF, computed: true },
  { id: "rate.jgb10", label: "国債10年（月平均）", group: "金融", mode: "rate", real: null, source: MOF, computed: true },
  { id: "rate.jgb30", label: "国債30年（月平均）", group: "金融", mode: "rate", real: null, source: MOF, computed: true },
  { id: "rate.base", label: "基準貸付利率", group: "金融", mode: "rate", real: null, source: BOJ },
];

export const DEFAULT_SELECTION: Record<CompareMode, string[]> = {
  yoy: ["cpi.total", "wage.nominal", "wage.real"],
  index: ["idx.cpi.total", "idx.wage.regular"],
  rate: ["rate.cpi.total", "rate.jgb10", "rate.call"],
};

/** 散布図で選べる系列（単位が%のもの。水準の物価は前年同月比と同じなので除く） */
export const SCATTER_SERIES = COMPARE_SERIES.filter((s) => s.mode !== "index" && !s.id.startsWith("rate.cpi."));

export type Point = { ym: number; value: number };

/** 水準の系列から前年同月比（%）を計算する。四半期の系列も ym の1年前と比べる */
export function yoyFromLevels(points: readonly Point[]): Point[] {
  const byYm = new Map(points.map((p) => [p.ym, p.value]));
  const result: Point[] = [];
  for (const p of points) {
    const before = byYm.get(p.ym - 100);
    if (before == null || before <= 0) continue;
    result.push({ ym: p.ym, value: Math.round((p.value / before - 1) * 1000) / 10 });
  }
  return result;
}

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
