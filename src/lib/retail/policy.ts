/**
 * 成立済みの制度（国税庁「消費税率引下げ特設サイト」で確認: 令和9年4月1日〜令和11年3月31日、
 * 飲食料品の税率を 8% から 1% に引下げ。令和8年12月14日成立）。
 * 実施日より前は、実施済みとは扱わない（reflection.ts の analyze が判定する）。
 */
export const FOOD_CUT = {
  label: "飲食料品の消費税率の臨時的な引下げ",
  note: "2026年12月14日成立、2027年4月1日〜2029年3月31日の2年間",
  effectiveDate: "2027-04-01",
  beforePercent: 8,
  afterPercent: 1,
  sourceUrl: "https://www.nta.go.jp/taxes/shiraberu/zeimokubetsu/shohi/keigenzeiritsu/zeiritsuhikisage.htm",
} as const;
