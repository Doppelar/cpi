import type { BrandChange, RetailItem } from "./parse";
import { addMonths, type ConditionBreak } from "./reflection";

const shorten = (value: string, max = 60) => {
  const flat = value.replace(/\s*\n+\s*/g, " ").trim();
  return flat.length > max ? `${flat.slice(0, max)}…` : flat;
};

/**
 * 品目の調査条件が切り替わる月を集める。
 * - 統計局の新旧対照表にある基本銘柄の改正（品目名だけの変更は除く）
 * - e-Stat の品目名にある「※YYYY年MM月までは…」（表章単位の変更）
 */
export function conditionBreaks(item: RetailItem, changes: readonly BrandChange[]): ConditionBreak[] {
  const breaks: ConditionBreak[] = changes
    .filter((change) => change.code === item.code && !change.nameOnly)
    .map((change) => ({
      ym: change.ym,
      reason: `基本銘柄の改正（旧: ${shorten(change.oldBrand)} → 新: ${shorten(change.newBrand)}）`,
    }));
  if (item.unitChangedAfterYm != null) {
    breaks.push({
      ym: addMonths(item.unitChangedAfterYm, 1),
      reason: `表章単位の変更（${item.unitNote ?? ""}）`,
    });
  }
  return breaks.sort((a, b) => a.ym - b.ym);
}
