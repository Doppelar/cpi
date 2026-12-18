import { describe, expect, it } from "vitest";
import {
  decodeText,
  estatDownloadUrl,
  parseCpiLongCsv,
  parseEstatListing,
  parseLongAmountCsv,
  parseLongWageSheet,
  pickFile,
} from "./long-parse";
import { amountValues, checkHeading, cpiValues, wageTableValues } from "./long-values";

const headRow = ["年", "1-12", "1-6", "7-12", "1-3", "4-6", "7-9", "10-12", 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, "4-3"];
const blank = (n: number) => Array.from({ length: n }, () => "");
const sheet = [
  ["毎月勤労統計調査(MONTHLY LABOUR SURVEY)", "", "", "", "", "賃金指数(Wage indices)　現金給与総額(Total cash earnings)"],
  ["　　事業所規模(Size of establishments)：", "", "", "", "", "５人以上(Establishments with 5 or more employees)"],
  ["　　就業形態(Type of Employment):", "", "", "", "", "就業形態計(Total)"],
  ["　　産業(Industry):", "", "", "", "", "調査産業計(Industries covered)"],
  ["　指数(Indices)", "", "", "", "令和２年平均＝１００(2020 average = 100)"],
  headRow,
  ["year", "年平均"],
  [1989, "-", ...blank(6), ...Array.from({ length: 12 }, () => "-"), "-"],
  [2025, 111.7, ...blank(6), 91.9, 90.7, 97.1, 94.8, 94.7, 161.5, 130.9, 94.2, 93.5, 94.2, 98.5, 198.6, 112.4],
  [2026, "", ...blank(6), 94.2, 93.8, 100.1, 98.2, 97.8, 168, 136.5, 97.9, 97.6, "", "", "", ""],
  ["　前年比(Year-on-year growth rates)：％(%)"],
  headRow,
  [2025, 2.3, ...blank(6), 1.8, 2.7, 2.3, 2, 1.4, 3.1, 3.4, 1.3, 2.1, 2.5, 1.7, 2.4, 2.5],
  [2026, "", ...blank(6), 2.5, 3.4, 3.1, 3.6, 3.3, 4, 4.3, 3.9, 4.4, "", "", "", ""],
];

describe("parseLongWageSheet", () => {
  it("指数と前年比の2段から、月と年平均を読み、空欄・「-」は入れない", () => {
    const table = parseLongWageSheet(sheet);
    expect(table).not.toBeNull();
    if (!table) return;
    expect(table.index.get("2025")).toBe(111.7);
    expect(table.index.get("2025-12")).toBe(198.6);
    expect(table.index.get("2026-09")).toBe(97.6);
    expect(table.index.has("2026-10")).toBe(false);
    expect(table.index.has("2026")).toBe(false);
    expect(table.index.has("1989-01")).toBe(false);
    expect(table.yoy.get("2025")).toBe(2.3);
    expect(table.yoy.get("2026-09")).toBe(4.4);
    expect(checkHeading("total.all", table.heading)).toBe(true);
    expect(checkHeading("total.part", table.heading)).toBe(false);
  });

  it("前年比は公表値をそのまま使い、指数から計算し直さない", () => {
    const table = parseLongWageSheet(sheet);
    if (!table) throw new Error("読めませんでした");
    const values = wageTableValues("total.all", table, "u");
    const yoy = values.find((v) => v.indicator === "wage.total.all.yoy" && v.period === "2026-01");
    expect(yoy?.value).toBe(2.5);
    expect(values.every((v) => v.status === "final")).toBe(true);
    const real = wageTableValues("real.all", table, "u");
    expect(real.some((v) => v.indicator === "wage.total.all.real_index")).toBe(true);
    expect(real.some((v) => v.indicator === "wage.total.all.real_yoy")).toBe(true);
  });

  it("年の見出しがない表は読まない", () => {
    expect(parseLongWageSheet([["何か別の表"], [2025, 1, 2]])).toBeNull();
  });
});

describe("parseLongAmountCsv", () => {
  const csv = [
    "種別,年,月,産業分類,規模,就業形態,現金給与総額,きまって支給する給与,所定内給与,所定外給与",
    "実数,2025,CY,TL  ,T,0,355941,287427,267532,19895",
    "実数,2025,CY,TL  ,0,0,408035,322301,297225,25076",
    "実数,2026,09,TL  ,T,2,114465,113742,110501,3241",
    "実数,2026,09,C   ,T,0,1,1,1,1",
    "実数,1990,01,TL  ,T,1,300000,250000,,",
  ].join("\n");

  it("調査産業計・5人以上だけを読み、年平均は年の期間にする", () => {
    const rows = parseLongAmountCsv(csv);
    expect(rows).toEqual([
      { period: "2025", worker: "all", values: { total: 355941, regular: 287427, scheduled: 267532 } },
      { period: "2026-09", worker: "part", values: { total: 114465, regular: 113742, scheduled: 110501 } },
      { period: "1990-01", worker: "general", values: { total: 300000, regular: 250000, scheduled: null } },
    ]);
  });

  it("欠測の所定内給与は値を作らない", () => {
    const values = amountValues(parseLongAmountCsv(csv) ?? [], "u");
    expect(values.filter((v) => v.period === "1990-01").map((v) => v.indicator)).toEqual([
      "wage.total.general.amount",
      "wage.regular.general.amount",
    ]);
  });
});

describe("parseCpiLongCsv", () => {
  const csv = [
    "類・品目,総合,生鮮食品を除く総合,持家の帰属家賃を除く総合",
    "類・品目符号(Group/Item code),0001,0161,0163",
    "ウエイト１万分比(Weight per 10000),10000,9621,8366",
    "197001,,,7.8",
    "202610,103.1,102.9,103.5",
    "2025  ,100.0,100.0,100.0",
  ].join("\r\n");

  it("符号で列を選び、月と年を読む（空欄は入れない）", () => {
    const series = parseCpiLongCsv(csv, ["0001", "0163"]);
    expect(series?.get("0001")?.get("2026-10")).toBe(103.1);
    expect(series?.get("0001")?.has("1970-01")).toBe(false);
    expect(series?.get("0163")?.get("1970-01")).toBe(7.8);
    expect(series?.get("0163")?.get("2025")).toBe(100);
    const values = cpiValues(series ?? new Map(), "index", "u");
    expect(values.find((v) => v.indicator === "cpi.ex_imputed.index" && v.period === "2026-10")?.value).toBe(103.5);
  });

  it("符号の行がなければ読まない", () => {
    expect(parseCpiLongCsv("a,b\n1,2", ["0001"])).toBeNull();
  });
});

describe("e-Stat の一覧", () => {
  const html = `<div class="stat-dataset_list-item"> <span>表番号&nbsp; 7</span> <span>現金給与総額 指数及び増減率－就業形態計（５人以上）</span>
    <span>調査年月&nbsp;&nbsp; 2026年9月</span> <span>公開（更新）日&nbsp;&nbsp; 2026-11-25</span>
    <a href="/stat-search/file-download?statInfId=000032189720&amp;fileKind=4">EXCEL</a></div>
    <div class="stat-dataset_list-item"> <span>表番号 1</span> 中分類指数（1970年～最新年） 調査年月 2025年 公開（更新）日 2026-08-07
    <a href="/stat-search/file-download?statInfId=000040482829&fileKind=1">CSV</a></div>`;

  it("ファイルの ID・名前・調査年月・更新日を読む", () => {
    const files = parseEstatListing(html);
    expect(files).toEqual([
      { statInfId: "000032189720", fileKind: "4", title: "現金給与総額 指数及び増減率－就業形態計（５人以上）", updatedOn: "2026-11-25", surveyPeriod: "2026年9月" },
      { statInfId: "000040482829", fileKind: "1", title: "中分類指数（1970年～最新年）", updatedOn: "2026-08-07", surveyPeriod: "2025年" },
    ]);
    expect(pickFile(files, "中分類指数（1970年～最新年）")?.statInfId).toBe("000040482829");
    expect(pickFile(files, "中分類指数（1970年1月～最新月）")).toBeNull();
    expect(estatDownloadUrl(files[0])).toBe(
      "https://www.e-stat.go.jp/stat-search/file-download?statInfId=000032189720&fileKind=4"
    );
  });

  it("Shift_JIS の CSV も文字にできる", () => {
    const bytes = new Uint8Array([0x91, 0x8d, 0x8d, 0x87]); // 「総合」
    expect(decodeText(bytes)).toBe("総合");
  });
});
