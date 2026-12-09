/** 家計調査のグラフ・表に渡す形への変換（純粋関数） */
import {
  CATEGORY_CODES,
  type CategoryCode,
  consumptionTree,
  type Household,
  type KakeiItemRow,
  type KakeiMonthlyRow,
  type KakeiSummaryRow,
  type Table1Code,
} from "./parse";

export type KakeiMonth = {
  ym: number;
  get: (code: Table1Code) => KakeiMonthlyRow | undefined;
};

/** 年月ごとにまとめる（古い順） */
export function groupByMonth(rows: readonly KakeiMonthlyRow[]): KakeiMonth[] {
  const byMonth = new Map<number, Map<Table1Code, KakeiMonthlyRow>>();
  for (const row of rows) {
    const month = byMonth.get(row.ym) ?? new Map<Table1Code, KakeiMonthlyRow>();
    month.set(row.code, row);
    byMonth.set(row.ym, month);
  }
  return [...byMonth.entries()]
    .filter(([, month]) => month.get("consumption")?.amount != null)
    .sort(([a], [b]) => a - b)
    .map(([ym, month]) => ({ ym, get: (code: Table1Code) => month.get(code) }));
}

/** グラフ1行分（年月ごと） */
export type KakeiChartRow = {
  ym: number;
  consumption: number | null;
  realYoy: number | null;
  nominalYoy: number | null;
  incomeReal: number | null;
  disposableReal: number | null;
  workerConsumptionReal: number | null;
  propensity: number | null;
  /** 実質増減率の3か月後方移動平均（PDF） */
  realMa3: number | null;
  /** 季節調整済実質指数（PDF） */
  saIndex: number | null;
  /** 季節調整済実質指数の前月比（PDF） */
  saMom: number | null;
} & Record<CategoryCode, number | null>;

export function buildChartRows(
  months: readonly KakeiMonth[],
  summary: readonly KakeiSummaryRow[] = []
): KakeiChartRow[] {
  const summaryByMonth = new Map(summary.map((row) => [row.ym, row]));
  return months.map(({ ym, get }) => {
    const pdf = summaryByMonth.get(ym);
    const categories = Object.fromEntries(
      CATEGORY_CODES.map((code) => [code, get(code)?.amount ?? null])
    ) as Record<CategoryCode, number | null>;
    return {
      ym,
      consumption: get("consumption")?.amount ?? null,
      realYoy: get("consumption")?.realYoy ?? null,
      nominalYoy: get("consumption")?.nominalYoy ?? null,
      incomeReal: get("income")?.realYoy ?? null,
      disposableReal: get("disposable")?.realYoy ?? null,
      workerConsumptionReal: get("workerConsumption")?.realYoy ?? null,
      propensity: get("propensity")?.amount ?? null,
      realMa3: pdf?.realMa3 ?? null,
      saIndex: pdf?.saIndex ?? null,
      saMom: pdf?.saMom ?? null,
      ...categories,
    };
  });
}

/** 名目と実質の差（おおよそ物価の上がり分、ポイント） */
export function priceGap(nominal: number | null, real: number | null): number | null {
  if (nominal == null || real == null) return null;
  return Math.round((nominal - real) * 10) / 10;
}

/** 前年同月の実質増減率が続けてマイナス（またはプラス）だった月数 */
export function streak(rows: readonly KakeiChartRow[]): { sign: -1 | 1; months: number } | null {
  const last = rows[rows.length - 1]?.realYoy;
  if (last == null || last === 0) return null;
  const sign = last < 0 ? -1 : 1;
  let months = 0;
  for (let i = rows.length - 1; i >= 0; i--) {
    const value = rows[i].realYoy;
    if (value == null || Math.sign(value) !== sign) break;
    months++;
  }
  return { sign, months };
}

export type Mover = {
  name: string;
  category: string;
  amount: number | null;
  rate: number | null;
  contrib: number;
};

/**
 * その月に消費支出を押し上げた・押し下げた中分類（寄与度の大きい順）。
 * 寄与度が出ていない項目（名目の増減率しかない項目）は除く。
 */
export function topMovers(
  items: readonly KakeiItemRow[],
  household: Household,
  count = 5
): { up: Mover[]; down: Mover[] } {
  const movers: Mover[] = consumptionTree(items).flatMap(({ item, children }) =>
    children
      .filter((child) => child.values[household].contrib != null)
      .map((child) => ({
        name: child.name,
        category: item.name,
        amount: child.values[household].amount,
        rate: child.values[household].rate,
        contrib: child.values[household].contrib as number,
      }))
  );
  const up = movers
    .filter((mover) => mover.contrib > 0)
    .sort((a, b) => b.contrib - a.contrib)
    .slice(0, count);
  const down = movers
    .filter((mover) => mover.contrib < 0)
    .sort((a, b) => a.contrib - b.contrib)
    .slice(0, count);
  return { up, down };
}

/** 第2表から名前で1行を探す */
export function findItem(items: readonly KakeiItemRow[], name: string) {
  return items.find((item) => item.name === name);
}

/** 円の表示（1,234円） */
export function formatYen(value: number | null): string {
  return value == null ? "—" : `${Math.round(value).toLocaleString("ja-JP")}円`;
}
