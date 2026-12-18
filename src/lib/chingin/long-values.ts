/** 長期時系列のファイルを stat_values の値にする（純粋関数） */
import type { StatValue } from "../stats/store";
import { type LongAmountRow, type LongWageTable } from "./long-parse";

export type WageTableKey = "total.all" | "total.general" | "total.part" | "scheduled.all" | "scheduled.general" | "scheduled.part" | "real.all";

/** e-Stat の一覧に出ている名前（長期時系列表）。名前が変わったら取り込みを止めて知らせる */
export const WAGE_TABLE_TITLES: Record<WageTableKey, string> = {
  "total.all": "現金給与総額 指数及び増減率－就業形態計（５人以上）",
  "total.general": "現金給与総額 指数及び増減率－一般労働者（５人以上）",
  "total.part": "現金給与総額 指数及び増減率－パートタイム労働者（５人以上）",
  "scheduled.all": "所定内給与 指数及び増減率－就業形態計（５人以上）",
  "scheduled.general": "所定内給与 指数及び増減率－一般労働者（５人以上）",
  "scheduled.part": "所定内給与 指数及び増減率－パートタイム労働者（５人以上）",
  "real.all":
    "実質賃金（現金給与総額） 指数及び増減率－就業形態計（５人以上）（調査産業計，製造業）－消費者物価指数（持家の帰属家賃を除く総合）による",
};

/** 表の見出しに必ず入っているはずの語（別の表を読まないための確認） */
const HEADING_WORDS: Record<WageTableKey, string[]> = {
  "total.all": ["現金給与総額", "5人以上", "就業形態計", "調査産業計"],
  "total.general": ["現金給与総額", "5人以上", "一般労働者", "調査産業計"],
  "total.part": ["現金給与総額", "5人以上", "パートタイム労働者", "調査産業計"],
  "scheduled.all": ["所定内給与", "5人以上", "就業形態計", "調査産業計"],
  "scheduled.general": ["所定内給与", "5人以上", "一般労働者", "調査産業計"],
  "scheduled.part": ["所定内給与", "5人以上", "パートタイム労働者", "調査産業計"],
  "real.all": ["実質賃金指数", "持家の帰属家賃を除く総合", "5人以上", "就業形態計", "調査産業計"],
};

export function checkHeading(key: WageTableKey, heading: string): boolean {
  return HEADING_WORDS[key].every((word) => heading.includes(word));
}

/** 長期時系列表の値（すべて確報） */
export function wageTableValues(key: WageTableKey, table: LongWageTable, sourceUrl: string): StatValue[] {
  const [section, worker] = key.split(".");
  const ids =
    section === "real"
      ? { index: "wage.total.all.real_index", yoy: "wage.total.all.real_yoy" }
      : { index: `wage.${section}.${worker}.index`, yoy: `wage.${section}.${worker}.yoy` };
  const list: StatValue[] = [];
  for (const [period, value] of table.index) list.push({ indicator: ids.index, period, value, status: "final", sourceUrl });
  for (const [period, value] of table.yoy) list.push({ indicator: ids.yoy, period, value, status: "final", sourceUrl });
  return list;
}

/** 実数・指数累積データの給与額（調査産業計・5人以上） */
export function amountValues(rows: readonly LongAmountRow[], sourceUrl: string): StatValue[] {
  return rows.flatMap((row) =>
    (["total", "regular", "scheduled"] as const)
      .filter((key) => row.values[key] != null)
      .map((key) => ({
        indicator: `wage.${key}.${row.worker}.amount`,
        period: row.period,
        value: row.values[key],
        status: "final" as const,
        sourceUrl,
      }))
  );
}

export const CPI_CODES = { all: "0001", ex_imputed: "0163" } as const;

/** 消費者物価指数（2025年基準）の指数・前年比 */
export function cpiValues(
  series: Map<string, Map<string, number>>,
  kind: "index" | "yoy",
  sourceUrl: string
): StatValue[] {
  return (Object.entries(CPI_CODES) as [keyof typeof CPI_CODES, string][]).flatMap(([key, code]) =>
    [...(series.get(code) ?? new Map<string, number>())].map(([period, value]) => ({
      indicator: `cpi.${key}.${kind}`,
      period,
      value,
      status: "final" as const,
      sourceUrl,
    }))
  );
}
