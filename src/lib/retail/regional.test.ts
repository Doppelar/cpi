import { describe, expect, it } from "vitest";
import type { RetailPoint } from "./parse";
import { CAPITAL_TILES, nationalChange, regionChange, regionalMonths } from "./regional";

const pts = (values: [number, number | null][], unit = "円"): RetailPoint[] =>
  values.map(([ym, value]) => ({ ym, value, mark: null, note: null, unit }));
const many = (make: () => RetailPoint[], count = 20) => Array.from({ length: count }, () => ({ points: make(), breaks: [] }));

describe("地図（都市ごとの変化率）", () => {
  it("47都道府県の庁所在市が重ならずに並ぶ", () => {
    expect(CAPITAL_TILES).toHaveLength(47);
    expect(new Set(CAPITAL_TILES.map((tile) => tile.area)).size).toBe(47);
    expect(new Set(CAPITAL_TILES.map((tile) => `${tile.col},${tile.row}`)).size).toBe(47);
  });

  it("最新月と1・3・10年前の同じ月を使う", () => {
    expect(regionalMonths(202611)).toEqual([202611, 202511, 202311, 201611]);
  });

  it("価格の比の幾何平均を変化率（%）にする", () => {
    const items = [...many(() => pts([[202511, 100], [202611, 110]]), 10), ...many(() => pts([[202511, 100], [202611, 100]]), 10)];
    expect(regionChange(items, 202511, 202611)).toEqual({ change: 4.9, items: 20 });
  });

  it("銘柄や単位が変わった品目、値がない品目は比べない。少なすぎれば出さない", () => {
    const items = [
      ...many(() => pts([[202511, 100], [202611, 100]])),
      { points: pts([[202511, 100], [202611, 1000]]), breaks: [{ ym: 202601, reason: "改正" }] },
      { points: pts([[202511, null], [202611, 300]]), breaks: [] },
    ];
    expect(regionChange(items, 202511, 202611)).toEqual({ change: 0, items: 20 });
    expect(regionChange(items.slice(0, 19), 202511, 202611)).toBeNull();
  });

  it("全国は都市を同じ重みで幾何平均し、値のない都市は除く", () => {
    expect(nationalChange([{ change: 21, items: 20 }, { change: 0, items: 20 }, null])).toEqual({ change: 10, cities: 2 });
    expect(nationalChange([null])).toBeNull();
  });
});
