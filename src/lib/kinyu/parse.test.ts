import { describe, expect, it } from "vitest";
import { bojPeriod, monthlyAverage, parseBojResponse, parseJgbCsv, parseWarekiDate } from "./parse";

describe("parseBojResponse", () => {
  it("系列ごとに日付と値を並べ、null を除く", () => {
    const json = { RESULTSET: [{ SERIES_CODE: "FXERM07", VALUES: { SURVEY_DATES: [202609, 202610, 202611], VALUES: [156.23, null, 158.96] } }] };
    expect(parseBojResponse(json)).toEqual({ FXERM07: [{ date: 202609, value: 156.23 }, { date: 202611, value: 158.96 }] });
    expect(() => parseBojResponse({ STATUS: 400 })).toThrow();
  });
  it("期間の表し方", () => {
    expect(bojPeriod(202611)).toBe("2026-11");
    expect(bojPeriod(20261207)).toBe("2026-12-07");
  });
});

describe("monthlyAverage", () => {
  it("日次を月平均に", () => {
    expect(monthlyAverage([{ date: 20261201, value: 0.5 }, { date: 20261202, value: 0.6 }, { date: 20261130, value: 0.4 }])).toEqual([
      { period: "2026-11", value: 0.4, count: 1 },
      { period: "2026-12", value: 0.55, count: 2 },
    ]);
  });
});

describe("parseJgbCsv", () => {
  it("和暦の日付と年限ごとの利回り", () => {
    const csv = ["国債金利情報,,,(単位 : %)", "基準日,1年,2年,10年,30年", "S49.9.24,10.327,9.362,-,-", "R8.11.30,1.685,1.804,2.71,3.944"].join("\r\n");
    const result = parseJgbCsv(csv, ["2年", "10年", "30年"]);
    expect(result?.["10年"]).toEqual([{ date: 20261130, value: 2.71 }]);
    expect(result?.["2年"]).toEqual([{ date: 19740924, value: 9.362 }, { date: 20261130, value: 1.804 }]);
    expect(parseJgbCsv(csv, ["50年"])).toBeNull();
    expect(parseWarekiDate("H31.4.30")).toBe(20190430);
  });
});
