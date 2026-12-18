import { describe, expect, it } from "vitest";
import {
  commonBaseYears,
  formatPeriod,
  joinPoints,
  latestMonthly,
  rebaser,
  type SeriesSet,
  sliceRange,
} from "./compare";

const set: SeriesSet = {
  wage: [
    ["2019", 101.2, 0],
    ["2020", 100, 0],
    ["2020-01", 86.5, 0],
    ["2020-02", 83.8, 0],
    ["2020-04", 86.3, 0],
    ["2026-10", 98.6, 1],
  ],
  cpi: [
    ["2020", 87.7, 0],
    ["2025", 100, 0],
    ["2020-01", 87.6, 0],
    ["2020-02", 87.5, 0],
    ["2020-03", 87.6, 0],
  ],
};

describe("joinPoints", () => {
  it("どちらかに値がある月だけを並べ、ない値は null にする（0 にしない）", () => {
    const rows = joinPoints(set, { w: "wage", c: "cpi" }, "monthly");
    expect(rows.map((row) => row.period)).toEqual(["2020-01", "2020-02", "2020-03", "2020-04", "2026-10"]);
    expect(rows[2]).toMatchObject({ w: null, c: 87.6 });
    expect(rows[3]).toMatchObject({ w: 86.3, c: null });
    expect(rows[4].preliminary).toBe(true);
  });

  it("年次は年平均だけを使う", () => {
    const rows = joinPoints(set, { w: "wage" }, "annual");
    expect(rows.map((row) => [row.period, row.w])).toEqual([["2019", 101.2], ["2020", 100]]);
  });
});

describe("基準年をそろえる", () => {
  it("両方に公式の年平均がある年だけを候補にする", () => {
    expect(commonBaseYears(set, ["wage", "cpi"])).toEqual(["2020"]);
  });

  it("基準年の年平均を100にする（基準年の年平均がなければ欠測）", () => {
    const toBase = rebaser(set, "cpi", "2020");
    expect(toBase(87.7)).toBe(100);
    expect(toBase(100)).toBe(114);
    expect(rebaser(set, "cpi", "2019")(100)).toBeNull();
    const rows = joinPoints(set, { c: "cpi" }, "monthly", { c: rebaser(set, "cpi", "2020") });
    expect(rows[0].c).toBe(99.9);
  });
});

describe("sliceRange", () => {
  const monthly = Array.from({ length: 150 }, (_, i) => {
    const total = 2014 * 12 + i;
    return { period: `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, "0")}`, preliminary: false };
  });

  it("月次は最新月から60か月・120か月", () => {
    expect(sliceRange(monthly, "5y", "monthly")).toHaveLength(60);
    expect(sliceRange(monthly, "10y", "monthly")).toHaveLength(120);
    expect(sliceRange(monthly, "5y", "monthly")[0].period).toBe("2021-07");
    expect(sliceRange(monthly, "all", "monthly")).toHaveLength(150);
  });

  it("年次は最新年から5年・10年", () => {
    const annual = Array.from({ length: 20 }, (_, i) => ({ period: String(2006 + i), preliminary: false }));
    expect(sliceRange(annual, "5y", "annual").map((row) => row.period)).toEqual(["2021", "2022", "2023", "2024", "2025"]);
  });
});

describe("latestMonthly / formatPeriod", () => {
  it("最新月と速報の印を返す", () => {
    expect(latestMonthly(set, "wage")).toEqual({ period: "2026-10", value: 98.6, preliminary: true });
    expect(latestMonthly(set, "none")).toBeNull();
    expect(formatPeriod("2026-09")).toBe("2026年9月");
    expect(formatPeriod("2025")).toBe("2025年");
  });
});
