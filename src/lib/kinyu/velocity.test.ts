import { describe, expect, it } from "vitest";
import { moneyVelocity } from "./velocity";

describe("moneyVelocity", () => {
  it("名目GDP（10億円）÷ その四半期のマネーストック平均（億円）", () => {
    const gdp = [{ ym: 202609, value: 698874.8 }, { ym: 202612, value: 700000 }];
    const m2 = [{ ym: 202607, value: 12700000 }, { ym: 202608, value: 12800000 }, { ym: 202609, value: 12900000 }, { ym: 202610, value: 13000000 }];
    // 6,988,748億円 ÷ 12,800,000億円 = 0.546
    expect(moneyVelocity(gdp, m2)).toEqual([{ ym: 202609, value: 0.546 }]);
  });
});
