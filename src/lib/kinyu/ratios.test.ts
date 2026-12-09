import { describe, expect, it } from "vitest";
import { equityToGdp, equityToMoney } from "./ratios";
import { bojQuarterPeriod } from "./parse";

describe("equityToGdp", () => {
  it("上場株式の時価（億円）÷ 名目GDP（10億円を億円に直す）を % で返す", () => {
    const equity = [{ ym: 202606, value: 13860867 }, { ym: 202609, value: 14000000 }];
    const gdp = [{ ym: 202606, value: 693000 }];
    // 13,860,867 ÷ 6,930,000 = 2.0001 → 200.0%
    expect(equityToGdp(equity, gdp)).toEqual([{ ym: 202606, value: 200 }]);
  });
});

describe("equityToMoney", () => {
  it("四半期の最後の月のマネーストックで割る", () => {
    const equity = [{ ym: 202606, value: 13000000 }];
    const m2 = [{ ym: 202605, value: 1 }, { ym: 202606, value: 12500000 }];
    expect(equityToMoney(equity, m2)).toEqual([{ ym: 202606, value: 104 }]);
  });
  it("その月の値がなければ飛ばす", () => {
    expect(equityToMoney([{ ym: 199712, value: 1 }], [{ ym: 200304, value: 1 }])).toEqual([]);
  });
});

describe("bojQuarterPeriod", () => {
  it("202602 → 2026Q2", () => {
    expect(bojQuarterPeriod(202602)).toBe("2026Q2");
    expect(bojQuarterPeriod(199704)).toBe("1997Q4");
    expect(bojQuarterPeriod(202611)).toBeNull();
  });
});
