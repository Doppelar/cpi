import { describe, expect, it } from "vitest";
import { findPrefectureCode, PREFECTURES } from "../stats/prefectures";
import { excelDate, parseFiscalYear, parseMinWageHistory, summarize } from "./parse";
import { findHistoryXlsx } from "./source";

describe("都道府県名", () => {
  it("空白入り・県なしの名前からコードを探す", () => {
    expect(findPrefectureCode("青　森")).toBe("02");
    expect(findPrefectureCode("茨　城　")).toBe("08");
    expect(findPrefectureCode("東　京")).toBe("13");
    expect(findPrefectureCode("京　都")).toBe("26");
    expect(findPrefectureCode("北海道")).toBe("01");
    expect(findPrefectureCode("全国加重平均額")).toBeNull();
  });
});

describe("parseMinWageHistory", () => {
  const prefRows = PREFECTURES.map((name, i) => [name.replace(/[都府県]$/, ""), 1000 + i, 46296, 1050 + i, 46661]);
  const rows = [
    ["年度", "令和７年度", "", "令和８年度", ""],
    ["都道府県名", "改定額(円)", "発効年月日", "改定額(円)", "発効年月日"],
    ...prefRows,
    ["全国加重平均額", 1121, "-", 1176.93, "-"],
  ];
  it("年度ごとに47都道府県の金額・発効日と全国加重平均を読む", () => {
    const result = parseMinWageHistory(rows);
    expect(result?.rows).toHaveLength(94);
    expect(result?.rows.find((r) => r.fiscalYear === 2026 && r.prefecture === "13")).toEqual({
      fiscalYear: 2026, prefecture: "13", amount: 1062, effective: "2027-10-01",
    });
    expect(result?.national.get(2025)).toBe(1121);
  });
  it("都道府県がそろっていなければ読まない", () => {
    expect(parseMinWageHistory(rows.slice(0, 10))).toBeNull();
  });
  it("年度と日付を読む", () => {
    expect(parseFiscalYear("令和８年度")).toBe(2026);
    expect(parseFiscalYear("平成14年度")).toBe(2002);
    expect(excelDate(46296)).toBe("2026-10-01");
    expect(excelDate("-")).toBeNull();
  });
});

describe("summarize / findHistoryXlsx", () => {
  it("最小・最大・平均・中央値", () => {
    expect(summarize([3, 1, 2, 10])).toEqual({ min: 1, max: 10, mean: 4, median: 2.5, gap: 9 });
  });
  it("改定状況の Excel を見つける", () => {
    const html = '<a href="/content/11200000/001.xlsx">セルフチェック</a><a data-icon="excel" href="/content/11200000/002.xlsx">平成14年度から令和８年度までの地域別最低賃金改定状況［29KB］';
    expect(findHistoryXlsx(html)).toBe("https://www.mhlw.go.jp/content/11200000/002.xlsx");
  });
});
