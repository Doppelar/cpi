import { describe, expect, it } from "vitest";
import { findEstatFile, parseJobRatio, parseLfsMain, parseLfsRegular, parsePrefectureRatio, parseYearCell } from "./parse";
import { PREFECTURES } from "../stats/prefectures";

describe("parseYearCell", () => {
  it("和暦・西暦の年", () => {
    expect(parseYearCell("昭和28年")).toBe(1953);
    expect(parseYearCell("令和元年")).toBe(2019);
    expect(parseYearCell(2013)).toBe(2013);
    expect(parseYearCell("2026年")).toBe(2026);
    expect(parseYearCell("※注_Notes")).toBeNull();
  });
});

describe("parseLfsMain", () => {
  const header = [
    ["", "", "", "", "労働力人口", "", "", "就業者", "", "", "雇用者", "", "", "完全失業者", "", "", "非労働力人口", "", "", "完全失業率（％）"],
    ["", "", "", "", "男女計", "男", "女", "男女計", "男", "女", "男女計", "男", "女", "男女計", "男", "女", "男女計", "男", "女", "男女計", "男", "女"],
  ];
  const row = (y: string | number, m: string) => [y, m, "", "", 7000, 3800, 3200, 6800, 3700, 3100, 6100, 3300, 2800, 170, 100, 70, 4000, 1700, 2300, 2.4, 2.6, 2.3];
  it("男女計・男・女の値を、年をまたいで読む", () => {
    const result = parseLfsMain([...header, row("令和7年", "12月"), row(2026, "1月"), row("", "2月")]);
    expect(result?.filter((o) => o.dimension === "unemploymentRate").map((o) => o.period)).toEqual(["2025-12", "2026-01", "2026-02"]);
    expect(result?.find((o) => o.dimension === "unemploymentRate|male")?.value).toBe(2.6);
  });
  it("見出しが違えば読まない", () => {
    expect(parseLfsRegular([...header, row(2026, "1月")])).toBeNull();
  });
});

describe("parseJobRatio", () => {
  it("季節調整値の月の列だけを読む", () => {
    const months = Array.from({ length: 12 }, (_, i) => `${i + 1}月`);
    const rows = [
      ["", "", ...months.map(() => "実数"), "季節調整値", ...months.slice(1).map(() => "季節調整値"), "季節調整値"],
      ["西暦", "和暦", ...months, ...months, "1～3月平均"],
      ["2026年", "令和８年", ...months.map(() => 1), ...months.map((_, i) => (i < 9 ? 1.1 : i === 9 ? 1.19 : "")), 1.2],
    ];
    const result = parseJobRatio(rows);
    expect(result).toHaveLength(10);
    expect(result?.at(-1)).toEqual({ period: "2026-10", dimension: "", value: 1.19 });
  });
});

describe("parsePrefectureRatio", () => {
  it("全国と47都道府県の列を読む", () => {
    const rows = [
      ["西暦", "和暦", "", "全国", ...PREFECTURES],
      ["2026年", "令和８年", "10月", 1.19, ...PREFECTURES.map((_, i) => 1 + i / 100)],
      ["1999年", "平成11年", "１月", 0.5, ...PREFECTURES.map(() => 0.5)],
    ];
    const result = parsePrefectureRatio(rows);
    expect(result).toHaveLength(48);
    expect(result?.find((o) => o.dimension === "13")?.value).toBe(1.12);
  });
});

describe("findEstatFile", () => {
  it("表番号の article から Excel の ID を探す", () => {
    const article = (no: string, id: string) =>
      `<article class="x"><span class="stat-sp">表番号&nbsp;</span><span>${no}</span><a href="/stat-search/file-download?statInfId=${id}&fileKind=0">EXCEL</a></article>`;
    const html = `<div>${article("1", "111")}${article("11", "222")}${article("1-a-1", "333")}</div>`;
    expect(findEstatFile(html, "1")).toBe("111");
    expect(findEstatFile(html, "11")).toBe("222");
    expect(findEstatFile(html, "1-a-1")).toBe("333");
    expect(findEstatFile(html, "3")).toBeNull();
  });
});
