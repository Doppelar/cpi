import { describe, expect, it } from "vitest";
import { findReleases, releaseFileUrl, yearEarlier } from "./source";
import { HOURS_AMOUNT_LAYOUT, parseAmountTable, parseIndexTable, parsePeriodLabel } from "./parse";

const wageHeader = [
  ["時系列表第１表　　賃金指数"],
  [],
  ["（事業所規模５人以上）"],
  ["", "", "調　査　産　業　計"],
  ["年　月", "", "", "", "", "一 般 労 働 者", "", "", "パートタイム労働者"],
  ["", "", "", "前年比", "実質前年比", "", "前年比", "実質前年比", "", "前年比", "実質前年比"],
];
const dataRow = (label: string, base: number) => [label, "", base, 1, -1, base + 1, 2, -2, base + 2, 3, -3];
const block = (title: string) => [[title], dataRow("　　2025年", 100), dataRow("　　2026年１月", 90), dataRow("　　　　　10月(速報)", 95)];

describe("parsePeriodLabel", () => {
  it("西暦・和暦・月だけ・速報の印を読む", () => {
    expect(parsePeriodLabel("　　2026年１月", null)).toMatchObject({ period: "2026-01", preliminary: false });
    expect(parsePeriodLabel("　　　　　10月(速報)", 2026)).toMatchObject({ period: "2026-10", preliminary: true });
    expect(parsePeriodLabel("　令和２年９月", null)).toMatchObject({ period: "2020-09" });
    expect(parsePeriodLabel("　　2025年", null)).toMatchObject({ period: "2025", annual: true });
    expect(parsePeriodLabel("１１月", null)).toBeNull();
  });
});

describe("parseIndexTable", () => {
  it("3つの区分と就業形態ごとに指数・前年比・実質前年比を読む", () => {
    const rows = [
      ...wageHeader,
      ...block("現　金　給　与　総　額"),
      ...block("きまって支給する給与"),
      ...block("所　定　内　給　与"),
    ];
    const result = parseIndexTable(rows, "wage");
    expect(result).not.toBeNull();
    const latest = result?.filter((row) => row.period === "2026-10" && row.section === "total");
    expect(latest).toEqual([
      { period: "2026-10", section: "total", worker: "all", index: 95, yoy: 1, realYoy: -1, preliminary: true },
      { period: "2026-10", section: "total", worker: "general", index: 96, yoy: 2, realYoy: -2, preliminary: true },
      { period: "2026-10", section: "total", worker: "part", index: 97, yoy: 3, realYoy: -3, preliminary: true },
    ]);
  });
  it("実質前年比の列がない古い形式は読まない", () => {
    const old = wageHeader.map((row) => row.map((cell) => (cell === "実質前年比" ? "" : cell)));
    expect(parseIndexTable([...old, ...block("現　金　給　与　総　額")], "wage")).toBeNull();
  });
});

describe("parseAmountTable", () => {
  it("題名の年月と、就業形態・産業ごとの実数を読む", () => {
    const rows = [
      ["第２表　月間実労働時間及び出勤日数"],
      ["（事業所規模５人以上、2026（令和８）年10月速報）"],
      ["就業形態計", "", "時間"],
      ["調 査 産 業 計", "", 135.8, -3.2, 125.6, -3.4, 10.2, 0, 17.5, -0.6],
      ["建　　設　　業", "", 161.7, -3.2, 148.8, -3.3, 12.9, -2.9, 19.8, -0.7],
      ["", "一般労働者", "時間"],
      ["", "調 査 産 業 計", 162.2, -3.2, 148.4, -3.5, 13.8, 0, 19.4, -0.7],
    ];
    const result = parseAmountTable(rows, HOURS_AMOUNT_LAYOUT);
    expect(result?.period).toBe("2026-10");
    expect(result?.preliminary).toBe(true);
    expect(result?.rows.map((row) => [row.worker, row.industry, row.values.total])).toEqual([
      ["all", "調査産業計", 135.8],
      ["all", "建設業", 161.7],
      ["general", "調査産業計", 162.2],
    ]);
  });
});

describe("findReleases", () => {
  it("同じ月は確報を先に、新しい順に並べる", () => {
    const html = [
      '<a href="/toukei/itiran/roudou/monthly/r08/2609p/2609p.html">',
      '<a href="/toukei/itiran/roudou/monthly/r08/2609r/2609r.html">',
      '<a href="/toukei/itiran/roudou/monthly/r08/2610p/2610p.html">',
    ].join("");
    expect(findReleases(html).map((r) => `${r.yymm}${r.kind}`)).toEqual(["2610p", "2609r", "2609p"]);
  });
  it("ファイルのURLと1年前の公表", () => {
    const release = { dir: "r08", yymm: "2610", kind: "p" as const };
    expect(releaseFileUrl(release, "t01")).toBe(
      "https://www.mhlw.go.jp/toukei/itiran/roudou/monthly/r08/2610p/xls/2610t01p.xlsx"
    );
    expect(yearEarlier(release)).toEqual({ dir: "r07", yymm: "2510", kind: "p" });
  });
});
