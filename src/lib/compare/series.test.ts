import { describe, expect, it } from "vitest";
import { alignSeries, correlation, correlationWord, parseSelection } from "./series";

describe("parseSelection", () => {
  it("知らない系列や単位の違う系列を除き、なければ既定にする", () => {
    expect(parseSelection("cpi.total,unknown,idx.cpi.total,wage.real", "yoy")).toEqual(["cpi.total", "wage.real"]);
    expect(parseSelection(undefined, "index")).toEqual(["idx.cpi.total", "idx.wage.regular"]);
  });
});

describe("alignSeries", () => {
  it("年月で並べ、ない値は null", () => {
    expect(alignSeries({ a: [{ ym: 202601, value: 1 }], b: [{ ym: 202602, value: 2 }] }, ["a", "b"])).toEqual([
      { ym: 202601, a: 1, b: null },
      { ym: 202602, a: null, b: 2 },
    ]);
  });
});

describe("correlation", () => {
  const s = (values: number[]) => values.map((value, i) => ({ ym: 202601 + i, value }));
  it("両方に値がある月だけで相関係数を出す", () => {
    const result = correlation(s([1, 2, 3, 4]), s([2, 4, 6, 8]));
    expect(result).toMatchObject({ r: 1, n: 4, from: 202601, to: 202604 });
    expect(correlation(s([1, 2, 3]), s([3, 2, 1])).r).toBe(-1);
  });
  it("サンプルが少ない・一定なら null", () => {
    expect(correlation(s([1, 2]), s([1, 2])).r).toBeNull();
    expect(correlation(s([1, 1, 1]), s([1, 2, 3])).r).toBeNull();
  });
  it("強さの言葉", () => {
    expect(correlationWord(0.85)).toBe("強い正の相関");
    expect(correlationWord(-0.5)).toBe("中程度の負の相関");
    expect(correlationWord(0.1)).toBe("相関はほとんどありません");
  });
});

import { rebaseToCommonStart } from "./series";
describe("rebaseToCommonStart", () => {
  it("共通の最初の月を100に揃える", () => {
    const result = rebaseToCommonStart(
      { a: [{ ym: 202601, value: 50 }, { ym: 202602, value: 55 }, { ym: 202603, value: 60 }], b: [{ ym: 202602, value: 200 }, { ym: 202603, value: 210 }] },
      ["a", "b"]
    );
    expect(result?.baseYm).toBe(202602);
    expect(result?.data.a).toEqual([{ ym: 202602, value: 100 }, { ym: 202603, value: 109.1 }]);
    expect(result?.data.b).toEqual([{ ym: 202602, value: 100 }, { ym: 202603, value: 105 }]);
  });
  it("共通の月がなければ null", () => {
    expect(rebaseToCommonStart({ a: [{ ym: 1, value: 1 }], b: [{ ym: 2, value: 1 }] }, ["a", "b"])).toBeNull();
  });
});

describe("yoyFromLevels", () => {
  it("1年前の同じ月（四半期）と比べた変化率（%）", async () => {
    const { yoyFromLevels } = await import("./series");
    const points = [
      { ym: 202506, value: 100 },
      { ym: 202509, value: 200 },
      { ym: 202606, value: 105 },
      { ym: 202609, value: 190 },
      { ym: 202612, value: 1 },
    ];
    expect(yoyFromLevels(points)).toEqual([
      { ym: 202606, value: 5 },
      { ym: 202609, value: -5 },
    ]);
  });
});
