import { describe, expect, it } from "vitest";
import type { RetailPoint } from "./parse";
import { chartRows, latestYmOf, median, parseAreaList, rangeStart, rankAreas, yearOverYear } from "./view";

const pts = (values: [number, number | null][]): RetailPoint[] =>
  values.map(([ym, value]) => ({ ym, value, mark: value == null ? "-" : null, note: null, unit: "円" }));

const areas = [
  { code: "13100", name: "東京都区部" },
  { code: "27100", name: "大阪市" },
  { code: "01100", name: "札幌市" },
];

describe("期間", () => {
  it("最新月を含めた12・36・120か月", () => {
    expect(rangeStart(202611, "1y")).toBe(202512);
    expect(rangeStart(202611, "3y")).toBe(202312);
    expect(rangeStart(202611, "10y")).toBe(201612);
    expect(rangeStart(202611, "all")).toBeNull();
  });
});

describe("前年同月比", () => {
  const points = pts([[202511, 200], [202611, 210]]);

  it("1年前と比べる", () => {
    expect(yearOverYear(points, 202611, [])).toBeCloseTo(5);
  });

  it("あいだで銘柄が変わったら出さない", () => {
    expect(yearOverYear(points, 202611, [{ ym: 202601, reason: "改正" }])).toBeNull();
  });

  it("どちらかの値がなければ出さない", () => {
    expect(yearOverYear(points, 202610, [])).toBeNull();
  });
});

describe("都市の順位", () => {
  const series = {
    "13100": pts([[202511, 200], [202611, 210]]),
    "27100": pts([[202611, 230]]),
    "01100": pts([[202611, null]]),
  };

  it("値のある都市を高い順に並べる", () => {
    expect(latestYmOf(series)).toBe(202611);
    expect(rankAreas(series, areas, 202611, [])).toEqual([
      { code: "27100", name: "大阪市", value: 230, yoy: null },
      { code: "13100", name: "東京都区部", value: 210, yoy: 5 },
    ]);
  });

  it("中央値", () => {
    expect(median([3, 1, 2])).toBe(2);
    expect(median([1, 2, 3, 4])).toBe(2.5);
    expect(median([])).toBeNull();
  });
});

describe("グラフの行", () => {
  it("都市ごとの値を月で並べ、期間外は除く", () => {
    const rows = chartRows(
      [
        { code: "13100", points: pts([[202609, 1], [202610, 2], [202611, 3]]) },
        { code: "27100", points: pts([[202611, 4]]) },
      ],
      202610,
      202611
    );
    expect(rows).toEqual([
      { ym: 202610, "13100": 2, "27100": null },
      { ym: 202611, "13100": 3, "27100": 4 },
    ]);
  });
});

describe("都市の指定", () => {
  it("知らないコードと重なりを除き、5件まで", () => {
    expect(parseAreaList("13100,99999,13100,27100", areas)).toEqual(["13100", "27100"]);
    expect(parseAreaList(undefined, areas)).toEqual([]);
    expect(parseAreaList("13100,27100,01100", areas, 2)).toEqual(["13100", "27100"]);
  });
});
