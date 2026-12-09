/** 最低賃金ページに渡す形への変換（純粋関数） */
import { prefectureName, PREFECTURES, prefectureCode } from "../stats/prefectures";
import { summarize } from "./parse";

type Value = { indicator: string; period: string; dimension: string; value: number };

export type PrefectureRow = {
  code: string;
  name: string;
  amount: number;
  previous: number | null;
  diff: number | null;
  rate: number | null;
  /** "2026-10-01" */
  effective: string | null;
};

export type MinWageView = {
  latestYear: number;
  years: number[];
  prefectures: PrefectureRow[];
  /** 年度ごとの全国加重平均（公表値） */
  national: { year: number; value: number }[];
  /** 都道府県コード → 年度ごとの金額 */
  history: Record<string, { year: number; value: number }[]>;
  stats: ReturnType<typeof summarize>;
};

const fiscalYear = (period: string) => {
  const match = /^FY(\d{4})$/.exec(period);
  return match ? Number(match[1]) : null;
};

const dateOf = (value: number | undefined) => {
  if (value == null) return null;
  const text = String(Math.round(value));
  return text.length === 8 ? `${text.slice(0, 4)}-${text.slice(4, 6)}-${text.slice(6)}` : null;
};

export function buildMinWageView(values: readonly Value[]): MinWageView | null {
  const amounts = new Map<string, Map<number, number>>();
  const effective = new Map<string, number>();
  const national: { year: number; value: number }[] = [];
  for (const value of values) {
    const year = fiscalYear(value.period);
    if (year == null) continue;
    if (value.indicator === "minwage.amount" && value.dimension) {
      const byYear = amounts.get(value.dimension) ?? new Map<number, number>();
      byYear.set(year, value.value);
      amounts.set(value.dimension, byYear);
    } else if (value.indicator === "minwage.effective" && value.dimension) {
      effective.set(`${value.dimension}|${year}`, value.value);
    } else if (value.indicator === "minwage.national_weighted") {
      national.push({ year, value: value.value });
    }
  }
  const years = [...new Set([...amounts.values()].flatMap((byYear) => [...byYear.keys()]))].sort((a, b) => a - b);
  const latestYear = years[years.length - 1];
  if (latestYear == null) return null;
  const prefectures: PrefectureRow[] = PREFECTURES.map((_, i) => prefectureCode(i))
    .filter((code) => amounts.get(code)?.has(latestYear))
    .map((code) => {
      const byYear = amounts.get(code) as Map<number, number>;
      const amount = byYear.get(latestYear) as number;
      const previous = byYear.get(latestYear - 1) ?? null;
      return {
        code,
        name: prefectureName(code),
        amount,
        previous,
        diff: previous == null ? null : amount - previous,
        rate: previous == null ? null : Math.round(((amount - previous) / previous) * 1000) / 10,
        effective: dateOf(effective.get(`${code}|${latestYear}`)),
      };
    });
  const history: MinWageView["history"] = {};
  for (const [code, byYear] of amounts) {
    history[code] = [...byYear.entries()].sort(([a], [b]) => a - b).map(([year, value]) => ({ year, value }));
  }
  return {
    latestYear,
    years,
    prefectures,
    national: national.sort((a, b) => a.year - b.year),
    history,
    stats: summarize(prefectures.map((row) => row.amount)),
  };
}

/** 2026 → "2026年度（令和8年度）" */
export function fiscalYearLabel(year: number): string {
  return `${year}年度（令和${year - 2018}年度）`;
}
