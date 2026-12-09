import { describe, expect, it } from "vitest";
import { buildMinWageView, fiscalYearLabel } from "./view";

const v = (indicator: string, period: string, value: number, dimension = "") => ({ indicator, period, dimension, value });

describe("buildMinWageView", () => {
  it("最新年度の都道府県ごとの金額と前年度からの引き上げ額をまとめる", () => {
    const view = buildMinWageView([
      v("minwage.amount", "FY2025", 1226, "13"),
      v("minwage.amount", "FY2026", 1280, "13"),
      v("minwage.effective", "FY2026", 20261001, "13"),
      v("minwage.amount", "FY2026", 1085, "47"),
      v("minwage.national_weighted", "FY2026", 1176.93),
      v("minwage.national_weighted", "FY2025", 1121),
    ]);
    expect(view?.latestYear).toBe(2026);
    expect(view?.prefectures[0]).toEqual({
      code: "13", name: "東京都", amount: 1280, previous: 1226, diff: 54, rate: 4.4, effective: "2026-10-01",
    });
    expect(view?.prefectures[1]).toMatchObject({ code: "47", previous: null, diff: null });
    expect(view?.national.map((n) => n.year)).toEqual([2025, 2026]);
    expect(view?.stats).toMatchObject({ min: 1085, max: 1280, gap: 195 });
  });
  it("値がなければ null", () => {
    expect(buildMinWageView([])).toBeNull();
    expect(fiscalYearLabel(2026)).toBe("2026年度（令和8年度）");
  });
});
