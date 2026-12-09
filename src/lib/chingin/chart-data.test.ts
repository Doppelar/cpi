import { describe, expect, it } from "vitest";
import { joinSeries, latestPair, monthlyMap, signStreak, toCsv, industryRows } from "./chart-data";

const v = (indicator: string, period: string, value: number, status: "preliminary" | "final" = "final", dimension = "") => ({
  indicator, period, dimension, value, status,
});

describe("joinSeries", () => {
  it("年月で並べ、ない値は null にする（0 にしない）", () => {
    const map = monthlyMap([
      v("wage.total.all.yoy", "2026-09", 4.4),
      v("wage.total.all.yoy", "2026-10", 3.6, "preliminary"),
      v("wage.total.all.real_yoy", "2026-10", 0.9, "preliminary"),
      v("wage.total.all.yoy", "2025", 2.3),
      v("wage.total.all.amount", "2026-10", 1, "final", "製造業"),
    ]);
    const rows = joinSeries(map, { nominal: "wage.total.all.yoy", real: "wage.total.all.real_yoy" });
    expect(rows).toEqual([
      { ym: 202609, preliminary: false, nominal: 4.4, real: null },
      { ym: 202610, preliminary: true, nominal: 3.6, real: 0.9 },
    ]);
  });
});

describe("latestPair / signStreak", () => {
  it("最新と前の月を返す", () => {
    const map = monthlyMap([v("x", "2026-09", 1), v("x", "2026-10", 2)]);
    expect(latestPair(map.get("x"))).toMatchObject({ ym: 202610, latest: { value: 2 }, previous: { value: 1 } });
    expect(latestPair(undefined)).toBeNull();
  });
  it("同じ符号が続いた月数を数える", () => {
    expect(signStreak([-1, 0.5, 1, 2])).toEqual({ sign: 1, months: 3 });
    expect(signStreak([1, null, -2])).toEqual({ sign: -1, months: 1 });
    expect(signStreak([0])).toBeNull();
  });
});

describe("industryRows / toCsv", () => {
  it("産業別に金額の大きい順に並べる", () => {
    const rows = industryRows(
      [v("a", "2026-10", 100, "final", "建設業"), v("a", "2026-10", 300, "final", "金融業"), v("a", "2026-10", 999)],
      "a",
      null,
      "2026-10"
    );
    expect(rows.map((r) => r.industry)).toEqual(["金融業", "建設業"]);
  });
  it("カンマを含むセルを引用符で囲む", () => {
    expect(toCsv(["産業", "円"], [["卸売業，小売業", 1], ["運輸業,郵便業", null]])).toBe(
      '産業,円\n卸売業，小売業,1\n"運輸業,郵便業",'
    );
  });
});

import { shiftYm } from "../stats/period";
describe("shiftYm", () => {
  it("年をまたいで月をずらす", () => {
    expect(shiftYm(202610, -11)).toBe(202511);
    expect(shiftYm(202601, -1)).toBe(202512);
    expect(shiftYm(202612, 1)).toBe(202701);
  });
});
