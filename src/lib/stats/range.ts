/** 期間の切り替え（指示書：1年・3年・5年・10年・20年・全期間） */
import { shiftYm } from "./period";

export type LongRangeId = "1y" | "3y" | "5y" | "10y" | "20y" | "all";

export const LONG_RANGES: readonly { id: LongRangeId; label: string }[] = [
  { id: "1y", label: "1年" },
  { id: "3y", label: "3年" },
  { id: "5y", label: "5年" },
  { id: "10y", label: "10年" },
  { id: "20y", label: "20年" },
  { id: "all", label: "全期間" },
];

const YEARS: Record<Exclude<LongRangeId, "all">, number> = { "1y": 1, "3y": 3, "5y": 5, "10y": 10, "20y": 20 };

/** 最新月を含めて n 年分の最初の年月。全期間は 0 */
export function longRangeStart(latestYm: number, range: LongRangeId): number {
  if (range === "all") return 0;
  return shiftYm(latestYm, -(YEARS[range] * 12 - 1));
}

/** データの期間より長い選択肢は出さない（取得できる範囲だけ表示する） */
export function availableRanges(firstYm: number, latestYm: number): readonly { id: LongRangeId; label: string }[] {
  return LONG_RANGES.filter((r) => r.id === "all" || longRangeStart(latestYm, r.id) > firstYm);
}
