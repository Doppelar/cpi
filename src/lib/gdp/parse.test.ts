import { describe, expect, it } from "vitest";
import { findQeCsv, findQeMenu, formatQuarter, parseQuarterLabel, parseQuarterlyCsv, quarterToYm, splitCsvLine } from "./parse";

const csv = [
  "実質季節調整系列,,,,,",
  ",国内総生産(支出側),民間最終消費支出,,民間企業設備,財貨・サービス,,",
  ",GDP(Expenditure Approach),PrivateConsumption,Consumption ofHouseholds,Private Non-Resi.Investment,Goods & Services,,",
  ",,,,,Net Exports,Exports,Imports",
  '1994/ 1- 3.,"465,077.4 ","252,353.1 ","248,594.5 ","75,393.7 ","-5,582.9 ","34,405.7 ","39,988.6 "',
  "4- 6.,-0.8 ,0.5 ,0.4 ,***,0.1 ,0.6 ,1.9 ",
  "＊年率で表示している。,,,,",
].join("\n");

describe("parseQuarterlyCsv", () => {
  it("英語の見出しで列を決め、四半期ごとに読む（*** は欠測）", () => {
    const result = parseQuarterlyCsv(csv);
    expect(result?.filter((o) => o.period === "1994Q1").map((o) => [o.dimension, o.value])).toEqual([
      ["", 465077.4],
      ["consumption", 252353.1],
      ["capex", 75393.7],
      ["netExports", -5582.9],
      ["exports", 34405.7],
      ["imports", 39988.6],
    ]);
    expect(result?.find((o) => o.period === "1994Q2" && o.dimension === "capex")).toBeUndefined();
    expect(result?.find((o) => o.period === "1994Q2" && o.dimension === "")?.value).toBe(-0.8);
  });
  it("国内総生産の列がなければ読まない", () => {
    expect(parseQuarterlyCsv(csv.replace("GDP(Expenditure Approach)", "X"))).toBeNull();
  });
});

describe("helpers", () => {
  it("CSV の引用符", () => {
    expect(splitCsvLine('a,"1,234",b')).toEqual(["a", "1,234", "b"]);
  });
  it("四半期の見出し", () => {
    expect(parseQuarterLabel("2026/ 1- 3.", null)).toEqual({ year: 2026, quarter: 1 });
    expect(parseQuarterLabel("10-12.", 2025)).toEqual({ year: 2025, quarter: 4 });
    expect(parseQuarterLabel("＊注", 2025)).toBeNull();
  });
  it("四半期と年月", () => {
    expect(quarterToYm("2026Q3")).toBe(202609);
    expect(formatQuarter(202609)).toBe("2026年7-9月期");
  });
  it("一覧から CSV とメニューを探す", () => {
    const menu = "https://www.esri.cao.go.jp/jp/sna/data/data_list/sokuhou/files/2026/qe263_2/gdemenuja.html";
    expect(findQeCsv('<a href="tables/gaku-mk2632.csv">', menu, "gaku-mk")).toBe(
      "https://www.esri.cao.go.jp/jp/sna/data/data_list/sokuhou/files/2026/qe263_2/tables/gaku-mk2632.csv"
    );
    expect(findQeCsv('<a href="tables/kgaku-mk2632.csv">', menu, "gaku-mk")).toBeNull();
    expect(findQeMenu('<a href="/jp/sna/data/data_list/sokuhou/files/2026/qe263_2/gdemenuja.html">', "https://www.esri.cao.go.jp/jp/sna/sokuhou/sokuhou_top.html")).toBe(menu);
  });
});
