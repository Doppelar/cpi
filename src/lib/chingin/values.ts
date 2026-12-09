/** 毎月勤労統計の表を、stat_values に入れる値の一覧にする（純粋関数） */
import {
  type AmountRow,
  type Cell,
  HOURS_AMOUNT_LAYOUT,
  type IndexRow,
  parseAmountTable,
  parseIndexTable,
  WAGE_AMOUNT_LAYOUT,
} from "./parse";
import { type MaikinRelease, releaseFileUrl } from "./source";

export type StatValue = {
  indicator: string;
  period: string;
  /** 産業名などの内訳（なければ空文字） */
  dimension?: string;
  value: number | null;
  status: "preliminary" | "final";
  sourceUrl: string;
};

function indexValues(rows: IndexRow[], kind: "wage" | "hours", url: string): StatValue[] {
  return rows.flatMap((row) => {
    const base = `${kind}.${row.section}.${row.worker}`;
    const status = row.preliminary ? ("preliminary" as const) : ("final" as const);
    const list: StatValue[] = [
      { indicator: `${base}.index`, period: row.period, value: row.index, status, sourceUrl: url },
      { indicator: `${base}.yoy`, period: row.period, value: row.yoy, status, sourceUrl: url },
    ];
    if (kind === "wage") {
      list.push({ indicator: `${base}.real_yoy`, period: row.period, value: row.realYoy, status, sourceUrl: url });
    }
    return list;
  });
}

function amountValues(
  rows: AmountRow[],
  kind: "wage" | "hours",
  sections: readonly string[],
  preliminary: boolean,
  url: string
): StatValue[] {
  const status = preliminary ? ("preliminary" as const) : ("final" as const);
  return rows.flatMap((row) =>
    sections.map((section) => ({
      indicator: `${kind}.${section}.${row.worker}.amount`,
      period: row.period,
      dimension: row.industry === "調査産業計" ? "" : row.industry,
      value: row.values[section] ?? null,
      status,
      sourceUrl: url,
    }))
  );
}

export function valuesFromTables(
  release: MaikinRelease,
  tables: Record<"t01" | "t02" | "c01" | "c02", Cell[][]>
): StatValue[] {
  const wage = parseIndexTable(tables.t01, "wage");
  const hours = parseIndexTable(tables.t02, "hours");
  if (!wage || !hours) throw new Error(`${release.yymm}${release.kind} の時系列表の形式が想定と違います`);
  const wageAmounts = parseAmountTable(tables.c01, WAGE_AMOUNT_LAYOUT);
  const hoursAmounts = parseAmountTable(tables.c02, HOURS_AMOUNT_LAYOUT);
  if (!wageAmounts || !hoursAmounts) throw new Error(`${release.yymm}${release.kind} の実数表の形式が想定と違います`);
  return [
    ...indexValues(wage, "wage", releaseFileUrl(release, "t01")),
    ...indexValues(hours, "hours", releaseFileUrl(release, "t02")),
    ...amountValues(wageAmounts.rows, "wage", ["total", "regular", "scheduled"], wageAmounts.preliminary, releaseFileUrl(release, "c01")),
    ...amountValues(hoursAmounts.rows, "hours", ["total", "scheduled", "overtime"], hoursAmounts.preliminary, releaseFileUrl(release, "c02")),
  ];
}
