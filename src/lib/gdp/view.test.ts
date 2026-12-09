import { describe, expect, it } from "vitest";
import { contributionRows, quarterlySeries } from "./view";

describe("contributionRows", () => {
  it("在庫と政府をまとめ、四半期を年月に", () => {
    const v = (dimension: string, value: number) => ({ indicator: "gdp.contrib", period: "2026Q3", dimension, value });
    const rows = contributionRows([v("", -0.2), v("consumption", -0.1), v("inventories", -0.1), v("publicInventories", 0.5), v("government", 0), v("publicInvestment", -0.1), v("netExports", -0.7)]);
    expect(rows).toEqual([{ ym: 202609, gdp: -0.2, consumption: -0.1, housing: null, capex: null, inventories: 0.4, public: -0.1, netExports: -0.7 }]);
    expect(quarterlySeries([{ indicator: "x", period: "2026Q1", dimension: "", value: 1 }], "x")).toEqual([{ ym: 202603, value: 1 }]);
  });
});
