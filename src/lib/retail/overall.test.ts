import { describe, expect, it } from "vitest";
import { isFoodTargetItem, overall, overallWindowStart } from "./overall";
import type { RetailPoint } from "./parse";

const pts = (values: [number, number | null][]): RetailPoint[] =>
  values.map(([ym, value]) => ({ ym, value, mark: null, note: null, unit: "円" }));

const settings = { effectiveDate: "2027-04-01", beforeRate: 0.08, afterRate: 0.01, compareYm: null };

describe("対象品目", () => {
  it("品目符号 1001〜1999 の、調査中で外食でない品目", () => {
    expect(isFoodTargetItem({ code: "01303", name: "牛乳(紙パック入り)", endedYm: null })).toBe(true);
    expect(isFoodTargetItem({ code: "02001", name: "清酒", endedYm: null })).toBe(false);
    expect(isFoodTargetItem({ code: "02101", name: "うどん(外食)", endedYm: null })).toBe(false);
    expect(isFoodTargetItem({ code: "01003", name: "うるち米(複数原料米)", endedYm: 201112 })).toBe(false);
    expect(isFoodTargetItem({ code: "07301", name: "ガソリン", endedYm: null })).toBe(false);
  });

  it("必要な月の始まりは、実施日の3か月前か最新の3か月の早いほう", () => {
    expect(overallWindowStart(202611, "2027-04-01")).toBe(202609);
    expect(overallWindowStart(202706, "2027-04-01")).toBe(202701);
  });
});

describe("全体の指標", () => {
  const base: [number, number][] = [[202701, 108], [202702, 108], [202703, 108]];

  it("品目の価格比の幾何平均で、全体の下落率・反映率を出す", () => {
    const result = overall(
      [
        { code: "01001", name: "A", points: pts([...base, [202704, 101]]), breaks: [] },
        { code: "01002", name: "B", points: pts([...base, [202704, 108]]), breaks: [] },
      ],
      settings,
      "2027-06-01"
    );
    expect(result.mode).toBe("actual");
    expect(result.compareYm).toBe(202704);
    const mean = Math.sqrt((101 / 108) * 1);
    const expectedDrop = (1 - 1.01 / 1.08) * 100;
    expect(result.expectedDrop).toBeCloseTo(expectedDrop);
    expect(result.actualDrop).toBeCloseTo((1 - mean) * 100);
    expect(result.rate).toBeCloseTo(((1 - mean) * 100 * 100) / expectedDrop);
    expect(result.medianRate).toBeCloseTo(50);
    expect(result.buckets.find((bucket) => bucket.label === "80〜120%")?.count).toBe(1);
    expect(result.index.at(-1)).toMatchObject({ ym: 202704, items: 2 });
    expect(result.index.at(-1)?.full).toBeCloseTo(93.52, 1);
  });

  it("銘柄が改正された品目・価格がない品目は除いて数える", () => {
    const result = overall(
      [
        { code: "01001", name: "A", points: pts([...base, [202704, 101]]), breaks: [] },
        { code: "01002", name: "B", points: pts([...base, [202704, 90]]), breaks: [{ ym: 202704, reason: "基本銘柄の改正" }] },
        { code: "01003", name: "C", points: pts([[202701, null], [202702, null], [202703, null], [202704, 50]]), breaks: [] },
      ],
      settings,
      "2027-06-01"
    );
    expect(result.used.map((item) => item.code)).toEqual(["01001"]);
    expect(result.excluded.map((item) => item.code).sort()).toEqual(["01002", "01003"]);
    expect(result.targetCount).toBe(3);
  });

  it("実施前は実績を出さない", () => {
    const result = overall(
      [{ code: "01001", name: "A", points: pts([[202609, 100], [202610, 100], [202611, 100]]), breaks: [] }],
      settings,
      "2026-12-24"
    );
    expect(result.mode).toBe("simulation");
    expect(result.rate).toBeNull();
    expect(result.actualDrop).toBeNull();
    expect(result.used).toHaveLength(1);
    expect(result.basePeriod).toEqual({ from: 202609, to: 202611 });
  });
});
