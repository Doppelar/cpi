/**
 * 飲食料品全体の指標（外部に依存しない関数）。
 *
 * 対象: 小売物価統計の品目符号 1001〜1999（統計局の品目分類で「食料」のうち、
 *       酒類〈2001〜〉と外食〈2101〜〉を除いた品目。2026年12月に e-Stat のメタ情報で品目名を確かめた）。
 * まとめ方: 品目ごとに「価格 ÷ 基準価格」を出し、品目数で割った単純な幾何平均（重みづけなし）。
 *          CPI のウエイトは使っていないので、家計の支出の大きさは反映しない。
 */
import type { RetailItem, RetailPoint } from "./parse";
import {
  addMonths,
  analyze,
  type ConditionBreak,
  fullReflectionPrice,
  parseDate,
  phaseOf,
  type TaxSettings,
  segmentOf,
  unitBreaks,
} from "./reflection";

export const FOOD_TARGET_RULE =
  "品目符号 1001〜1999（食料のうち酒類・外食を除く品目。調査を終えた品目は除く）";

export function isFoodTargetItem(item: Pick<RetailItem, "code" | "name" | "endedYm">): boolean {
  return /^01\d{3}$/.test(item.code) && item.endedYm == null && !item.name.includes("外食");
}

/** 全体の指標に必要な月の始まり（基準期間の自動設定が入るように） */
export function overallWindowStart(latestYm: number, effectiveDate: string): number {
  const date = parseDate(effectiveDate);
  const beforeEffective = date ? addMonths(date.ym, -3) : latestYm;
  return Math.min(beforeEffective, addMonths(latestYm, -2));
}

export type OverallItemInput = { code: string; name: string; points: RetailPoint[]; breaks: ConditionBreak[] };

export type ItemOutcome = { code: string; name: string; base: number; price: number; ratio: number; rate: number | null };

export type OverallResult = {
  mode: "simulation" | "actual";
  simulationReason: string | null;
  basePeriod: { from: number; to: number } | null;
  compareYm: number | null;
  targetCount: number;
  used: ItemOutcome[];
  excluded: { code: string; name: string; reason: string }[];
  expectedDrop: number;
  actualDrop: number | null;
  rate: number | null;
  medianRate: number | null;
  buckets: { label: string; count: number }[];
  /** 基準期間＝100 とした、品目の価格比の幾何平均 */
  index: { ym: number; value: number | null; items: number; full: number | null }[];
};

const geometricMean = (values: readonly number[]) =>
  values.length === 0 ? null : Math.exp(values.reduce((sum, value) => sum + Math.log(value), 0) / values.length);

export const RATE_BUCKETS: readonly { label: string; test: (rate: number) => boolean }[] = [
  { label: "マイナス（値上がり）", test: (rate) => rate < 0 },
  { label: "0〜50%", test: (rate) => rate >= 0 && rate < 50 },
  { label: "50〜80%", test: (rate) => rate >= 50 && rate < 80 },
  { label: "80〜120%", test: (rate) => rate >= 80 && rate <= 120 },
  { label: "120%超", test: (rate) => rate > 120 },
];

/**
 * 対象品目それぞれを analyze() で比べ、全体にまとめる。
 * 品目ごとの判定（欠損・銘柄の改正・実施前など）は1品目の場合と同じ。
 */
export function overall(
  items: readonly OverallItemInput[],
  settings: Pick<TaxSettings, "effectiveDate" | "beforeRate" | "afterRate" | "compareYm">,
  today: string
): OverallResult {
  const full = fullReflectionPrice(1, settings.beforeRate, settings.afterRate);
  const expectedDrop = (1 - full) * 100;
  const used: ItemOutcome[] = [];
  const excluded: OverallResult["excluded"] = [];
  let mode: OverallResult["mode"] = "actual";
  let simulationReason: string | null = null;
  let basePeriod: OverallResult["basePeriod"] = null;
  let compareYm: number | null = null;
  const baseByItem = new Map<string, { base: number; segment: number; breaks: ConditionBreak[] }>();

  for (const item of items) {
    const result = analyze(
      item.points,
      item.breaks,
      { ...settings, targeted: true, baseFrom: null, baseTo: null },
      today
    );
    if (result.mode === "simulation") {
      mode = "simulation";
      simulationReason ??= result.simulationReason;
    }
    if (result.basePeriod) basePeriod ??= { from: result.basePeriod.from, to: result.basePeriod.to };
    if (!result.base) {
      excluded.push({ code: item.code, name: item.name, reason: result.issues[0] ?? "基準価格を出せません" });
      continue;
    }
    const allBreaks = [...item.breaks, ...unitBreaks(item.points)];
    const baseTo = result.basePeriod!.to;
    baseByItem.set(item.code, { base: result.base.value, segment: segmentOf(baseTo, allBreaks), breaks: allBreaks });
    if (result.mode === "actual") {
      if (result.latest == null || result.rate == null) {
        excluded.push({
          code: item.code,
          name: item.name,
          reason: result.issues.find((issue) => !issue.startsWith("この品目は減税の対象外")) ?? "比較月の価格がありません",
        });
        continue;
      }
      compareYm = compareYm == null ? result.latest.ym : Math.max(compareYm, result.latest.ym);
      used.push({
        code: item.code,
        name: item.name,
        base: result.base.value,
        price: result.latest.value,
        ratio: result.latest.value / result.base.value,
        rate: result.rate,
      });
    } else {
      used.push({ code: item.code, name: item.name, base: result.base.value, price: NaN, ratio: NaN, rate: null });
    }
  }

  // 実績は、そろって比べられる月（いちばん新しい比較月）にそろえる
  let finalUsed = used;
  if (mode === "actual" && compareYm != null) {
    finalUsed = [];
    for (const outcome of used) {
      if (settings.compareYm != null) {
        finalUsed.push(outcome);
        continue;
      }
      const item = items.find((entry) => entry.code === outcome.code)!;
      const point = item.points.find((entry) => entry.ym === compareYm);
      const base = baseByItem.get(outcome.code)!;
      if (point?.value == null || segmentOf(compareYm, base.breaks) !== base.segment) {
        excluded.push({ code: outcome.code, name: outcome.name, reason: "最新の比較月に比べられる価格がありません" });
        continue;
      }
      const ratio = point.value / outcome.base;
      finalUsed.push({ ...outcome, price: point.value, ratio, rate: ((1 - ratio) / (1 - full)) * 100 });
    }
  }

  const ratios = mode === "actual" ? finalUsed.map((outcome) => outcome.ratio) : [];
  const mean = geometricMean(ratios);
  const actualDrop = mean == null ? null : (1 - mean) * 100;
  const rate = actualDrop == null || Math.abs(expectedDrop) < 1e-9 ? null : (actualDrop / expectedDrop) * 100;
  const rates = finalUsed.map((outcome) => outcome.rate).filter((value): value is number => value != null);
  const sorted = [...rates].sort((a, b) => a - b);
  const medianRate =
    sorted.length === 0
      ? null
      : sorted.length % 2
        ? sorted[(sorted.length - 1) / 2]
        : (sorted[sorted.length / 2 - 1] + sorted[sorted.length / 2]) / 2;

  const months = new Set<number>();
  for (const item of items) for (const point of item.points) if (basePeriod && point.ym >= basePeriod.from) months.add(point.ym);
  const fullFrom = (() => {
    const date = parseDate(settings.effectiveDate);
    return date ? (date.day > 1 ? addMonths(date.ym, 1) : date.ym) : null;
  })();
  const index = [...months]
    .sort((a, b) => a - b)
    .map((ym) => {
      const values: number[] = [];
      for (const item of items) {
        const base = baseByItem.get(item.code);
        if (!base || segmentOf(ym, base.breaks) !== base.segment) continue;
        const value = item.points.find((point) => point.ym === ym)?.value;
        if (value != null) values.push(value / base.base);
      }
      const mean = geometricMean(values);
      return {
        ym,
        value: mean == null ? null : Math.round(mean * 10000) / 100,
        items: values.length,
        full: fullFrom != null && ym >= fullFrom && phaseOf(ym, settings.effectiveDate) === "after" ? Math.round(full * 10000) / 100 : null,
      };
    });

  return {
    mode,
    simulationReason,
    basePeriod,
    compareYm: mode === "actual" ? (settings.compareYm ?? compareYm) : null,
    targetCount: items.length,
    used: finalUsed,
    excluded,
    expectedDrop,
    actualDrop: mode === "actual" ? actualDrop : null,
    rate: mode === "actual" ? rate : null,
    medianRate: mode === "actual" ? medianRate : null,
    buckets: RATE_BUCKETS.map((bucket) => ({ label: bucket.label, count: rates.filter(bucket.test).length })),
    index,
  };
}

/** 長い期間の指数に使う品目（調査を終えた品目も、その期間は使う） */
export function isFoodHistoryItem(item: Pick<RetailItem, "code" | "name">): boolean {
  return /^01\d{3}$/.test(item.code) && !item.name.includes("外食");
}

/** value: 指数の水準 / yoy: 前年同月比（%） / items: その月の計算に使えた品目数 */
export type IndexPoint = { ym: number; value: number | null; yoy: number | null; items: number };

/** 1か月の比を計算するのに必要な最少の品目数（これより少ない月は計算しない） */
export const MIN_CHAIN_ITEMS = 20;

type PreparedItem = { byYm: Map<number, number>; breaks: ConditionBreak[] };

/** from → to の価格の比を、両方に価格があり銘柄・単位が同じ品目について対数で集める */
function logRatios(prepared: readonly PreparedItem[], from: number, to: number): number[] {
  const logs: number[] = [];
  for (const item of prepared) {
    const now = item.byYm.get(to);
    const before = item.byYm.get(from);
    if (now == null || before == null) continue;
    if (segmentOf(to, item.breaks) !== segmentOf(from, item.breaks)) continue;
    logs.push(Math.log(now / before));
  }
  return logs;
}

const geoMean = (logs: readonly number[]) => Math.exp(logs.reduce((sum, value) => sum + value, 0) / logs.length);

/**
 * 長い期間の指数（前年同月とつなぐ連鎖方式）。
 * 品目ごとの「今月 ÷ 前年同月」の幾何平均を、前年同月の水準にかけてつなぐ。
 * 前月とつなぐと、旬のある品目（野菜・果物など）の値動きで下向きにずれていくため、季節が同じ月どうしで比べる。
 * 最初の12か月は、最初の月との比で水準を決める。前年同月の水準がない月だけ、前月とつなぐ。
 * 両方の月に価格があり、銘柄・単位が変わっていない品目だけを使う。
 * 最初の月を 100 とする（あとで rebaseIndex で基準を変える）。
 */
export function chainedIndex(items: readonly { points: readonly RetailPoint[]; breaks: readonly ConditionBreak[] }[]): IndexPoint[] {
  const prepared: PreparedItem[] = items.map((item) => ({
    byYm: new Map(item.points.filter((point) => point.value != null && point.value > 0).map((point) => [point.ym, point.value!])),
    breaks: [...item.breaks, ...unitBreaks(item.points)],
  }));
  const months = [...new Set(items.flatMap((item) => item.points.map((point) => point.ym)))].sort((a, b) => a - b);
  if (months.length === 0) return [];
  const first = months[0];
  const firstYearEnd = addMonths(first, 12);
  const levels = new Map<number, number>([[first, 100]]);
  const result: IndexPoint[] = [];
  for (const ym of months) {
    let count = ym === first ? prepared.filter((item) => item.byYm.has(ym)).length : 0;
    if (ym !== first) {
      // つなぐ相手: 前年同月（最初の1年は最初の月）→ 前月 の順に、水準があり品目が足りるもの
      const candidates = [ym < firstYearEnd ? first : addMonths(ym, -12), addMonths(ym, -1)];
      for (const from of candidates) {
        const level = levels.get(from);
        if (level == null) continue;
        const logs = logRatios(prepared, from, ym);
        if (logs.length < MIN_CHAIN_ITEMS) continue;
        levels.set(ym, level * geoMean(logs));
        count = logs.length;
        break;
      }
    }
    const value = levels.get(ym) ?? null;
    const yearAgo = levels.get(addMonths(ym, -12));
    const yoy = value != null && yearAgo != null ? Math.round((value / yearAgo - 1) * 1000) / 10 : null;
    result.push({ ym, value, yoy, items: count });
  }
  return result;
}

/** from〜to の平均を 100 にそろえる（その期間に値がなければ null を返す） */
export function rebaseIndex(points: readonly IndexPoint[], from: number, to: number): IndexPoint[] | null {
  const base = points.filter((point) => point.ym >= from && point.ym <= to && point.value != null);
  if (base.length === 0) return null;
  const mean = base.reduce((sum, point) => sum + point.value!, 0) / base.length;
  return points.map((point) => ({
    ...point,
    value: point.value == null ? null : Math.round((point.value / mean) * 10000) / 100,
  }));
}
