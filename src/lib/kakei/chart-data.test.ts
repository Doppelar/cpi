import { describe, expect, it } from "vitest";
import { buildChartRows, groupByMonth, priceGap, streak, topMovers } from "./chart-data";
import type { KakeiItemRow, KakeiMonthlyRow } from "./parse";

const monthly = (ym: number, code: KakeiMonthlyRow["code"], amount: number, realYoy: number) =>
  ({ ym, code, amount, nominalYoy: realYoy + 3, realYoy, contrib: null }) as KakeiMonthlyRow;

describe("groupByMonth / buildChartRows", () => {
  it("年月ごとにまとめ、消費支出のない月は除く", () => {
    const rows = buildChartRows(
      groupByMonth([
        monthly(202610, "consumption", 310784, -1.4),
        monthly(202610, "food", 96613, -0.3),
        monthly(202609, "consumption", 289536, -6.8),
        monthly(202608, "food", 100, 1),
      ])
    );
    expect(rows.map((row) => row.ym)).toEqual([202609, 202610]);
    expect(rows[1]).toMatchObject({ consumption: 310784, realYoy: -1.4, nominalYoy: 1.6, food: 96613, housing: null });
    expect(rows[1].saIndex).toBeNull();
  });

  it("PDF の季節調整済実質指数を、同じ年月の行に重ねる", () => {
    const rows = buildChartRows(groupByMonth([monthly(202610, "consumption", 310784, -1.4)]), [
      { ym: 202610, realMa3: -3.7, saIndex: 95.6, saMom: 1.9 },
      { ym: 202609, realMa3: -4.5, saIndex: 93.8, saMom: -2.8 },
    ]);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ realMa3: -3.7, saIndex: 95.6, saMom: 1.9 });
  });
});

describe("priceGap", () => {
  it("名目と実質の差を小数1けたで返す", () => {
    expect(priceGap(1.3, -1.4)).toBe(2.7);
    expect(priceGap(null, -1.4)).toBeNull();
  });
});

describe("streak", () => {
  it("最新月から続いている同じ向きの月数を数える", () => {
    const rows = buildChartRows(
      groupByMonth([
        monthly(202607, "consumption", 1, 0.5),
        monthly(202608, "consumption", 1, -3.1),
        monthly(202609, "consumption", 1, -6.8),
        monthly(202610, "consumption", 1, -1.4),
      ])
    );
    expect(streak(rows)).toEqual({ sign: -1, months: 3 });
  });
});

describe("topMovers", () => {
  const item = (seq: number, name: string, level: number, contrib: number | null): KakeiItemRow => ({
    seq,
    name,
    level,
    unit: null,
    rateKind: contrib == null && level === 5 ? "nominal" : "real",
    values: {
      all: { amount: 100, rate: 1, contrib },
      workers: { amount: 100, rate: 1, contrib },
      noOccupation: { amount: 100, rate: 1, contrib },
    },
  });
  it("中分類を寄与度の大きい順に、押し上げ・押し下げに分ける", () => {
    const items = [
      item(1, "消費支出", 3, -1.4),
      item(2, "食料", 4, -0.09),
      item(3, "外食", 5, 0.24),
      item(4, "米", 6, 0.5),
      item(5, "菓子類", 5, -0.07),
      item(6, "光熱・水道", 4, -0.81),
      item(7, "電気代", 5, -0.62),
      item(8, "健康保持用摂取品", 5, null),
      item(9, "非消費支出", 3, null),
    ];
    const { up, down } = topMovers(items, "all");
    expect(up.map((m) => m.name)).toEqual(["外食"]);
    expect(down.map((m) => [m.name, m.category])).toEqual([
      ["電気代", "光熱・水道"],
      ["菓子類", "食料"],
    ]);
  });
});
