import { describe, expect, it } from "vitest";
import { latestWithChanges, monthlySeries, shareSeries } from "./series";

describe("monthlySeries / latestWithChanges / shareSeries", () => {
  const values = [
    { indicator: "a", period: "2025-10", dimension: "", value: 2.5 },
    { indicator: "a", period: "2026-09", dimension: "", value: 2.6 },
    { indicator: "a", period: "2026-10", dimension: "", value: 2.4 },
    { indicator: "a", period: "2026-10", dimension: "male", value: 2.6 },
  ];
  it("月の古い順に、内訳ごとに", () => {
    expect(monthlySeries(values, "a").map((p) => p.ym)).toEqual([202510, 202609, 202610]);
    expect(monthlySeries(values, "a", "male")).toEqual([{ ym: 202610, value: 2.6 }]);
  });
  it("前月と前年同月", () => {
    expect(latestWithChanges(monthlySeries(values, "a"))).toEqual({ ym: 202610, value: 2.4, previous: 2.6, yearAgo: 2.5 });
    expect(latestWithChanges([])).toBeNull();
  });
  it("割合（小数1けた）", () => {
    expect(shareSeries([{ ym: 1, value: 2153 }], [{ ym: 1, value: 3756 }])).toEqual([{ ym: 1, value: 36.4 }]);
  });
});
