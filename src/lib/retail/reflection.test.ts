import { describe, expect, it } from "vitest";
import {
  addMonths,
  analyze,
  dropRate,
  fullReflectionPrice,
  phaseOf,
  type PricePoint,
  reflectionRate,
  resolveBasePeriod,
  type TaxSettings,
  unitBreaks,
} from "./reflection";

const settings = (overrides: Partial<TaxSettings> = {}): TaxSettings => ({
  effectiveDate: "2026-04-01",
  beforeRate: 0.08,
  afterRate: 0,
  targeted: true,
  baseFrom: null,
  baseTo: null,
  ...overrides,
});

const series = (values: [number, number | null][]): PricePoint[] =>
  values.map(([ym, value]) => ({ ym, value, unit: "円" }));

describe("計算式", () => {
  it("全額反映した場合の税込価格は 基準 × (1+後) ÷ (1+前)", () => {
    expect(fullReflectionPrice(108, 0.08, 0)).toBeCloseTo(100);
    expect(fullReflectionPrice(110, 0.1, 0.08)).toBeCloseTo(108);
  });

  it("反映率は丸めず、マイナスや100%超もそのまま返す", () => {
    expect(reflectionRate(108, 104, 100)).toBeCloseTo(50);
    expect(reflectionRate(108, 110, 100)).toBeCloseTo(-25);
    expect(reflectionRate(108, 96, 100)).toBeCloseTo(150);
  });

  it("分母がゼロなら null（算出対象外）", () => {
    expect(reflectionRate(108, 100, 108)).toBeNull();
    expect(dropRate(0, 10)).toBeNull();
  });

  it("月の足し引き", () => {
    expect(addMonths(202601, -1)).toBe(202512);
    expect(addMonths(202611, 3)).toBe(202702);
  });

  it("実施日が月の途中なら、その月は移行月", () => {
    expect(phaseOf(202603, "2026-04-01")).toBe("before");
    expect(phaseOf(202604, "2026-04-01")).toBe("after");
    expect(phaseOf(202604, "2026-04-15")).toBe("transition");
    expect(phaseOf(202605, "2026-04-15")).toBe("after");
    expect(phaseOf(202604, null)).toBeNull();
  });
});

describe("基準期間", () => {
  it("指定がなければ実施日の直前3か月", () => {
    expect(resolveBasePeriod([], settings())).toEqual({ from: 202601, to: 202603, auto: true });
  });

  it("実施日がまだ先で調査結果がなければ、値のある最新の3か月", () => {
    const points = series([[202609, 100], [202610, 101], [202611, 102]]);
    expect(resolveBasePeriod(points, settings({ effectiveDate: "2027-04-01" }))).toEqual({
      from: 202609,
      to: 202611,
      auto: true,
    });
  });

  it("実施日もなければ最新の値がある3か月", () => {
    const points = series([[202608, 100], [202609, 101], [202610, null]]);
    expect(resolveBasePeriod(points, settings({ effectiveDate: null }))).toEqual({
      from: 202607,
      to: 202609,
      auto: true,
    });
  });
});

describe("analyze", () => {
  const points = series([
    [202601, 108],
    [202602, 108],
    [202603, 108],
    [202604, 104],
    [202605, null],
  ]);

  it("実施後の最新の値で反映率を出す（欠損の月は飛ばす）", () => {
    const result = analyze(points, [], settings(), "2026-12-24");
    expect(result.mode).toBe("actual");
    expect(result.base?.value).toBe(108);
    expect(result.latest).toEqual({ ym: 202604, value: 104 });
    expect(result.fullPrice).toBeCloseTo(100);
    expect(result.rate).toBeCloseTo(50);
    expect(result.actualDrop).toBeCloseTo((4 / 108) * 100);
    expect(result.expectedDrop).toBeCloseTo((8 / 108) * 100);
    expect(result.chart.find((row) => row.ym === 202604)?.full).toBe(100);
    expect(result.chart.find((row) => row.ym === 202603)?.full).toBeNull();
  });

  it("比較月を指定でき、価格のない月なら算出しない", () => {
    const pts = series([[202601, 108], [202602, 108], [202603, 108], [202604, 104], [202605, 102]]);
    expect(analyze(pts, [], settings({ compareYm: 202604 }), "2026-12-24").rate).toBeCloseTo(50);
    expect(analyze(pts, [], settings(), "2026-12-24").rate).toBeCloseTo(75);
    const bad = analyze(points, [], settings({ compareYm: 202605 }), "2026-12-24");
    expect(bad.rate).toBeNull();
    expect(bad.issues.join()).toContain("比較月");
  });

  it("実施日が未設定・実施前なら実績の反映率は出さない", () => {
    expect(analyze(points, [], settings({ effectiveDate: null }), "2026-12-24")).toMatchObject({
      mode: "simulation",
      rate: null,
    });
    const future = analyze(points, [], settings({ effectiveDate: "2027-04-01" }), "2026-12-24");
    expect(future.mode).toBe("simulation");
    expect(future.rate).toBeNull();
    expect(future.simulationReason).toContain("実施日より前");
  });

  it("実施後の調査結果がなければシミュレーション", () => {
    const result = analyze(points.slice(0, 3), [], settings(), "2026-12-24");
    expect(result.mode).toBe("simulation");
    expect(result.fullPrice).toBeCloseTo(100);
  });

  it("対象外の品目・税率が同じなら算出対象外", () => {
    expect(analyze(points, [], settings({ targeted: false }), "2026-12-24").rate).toBeNull();
    expect(analyze(points, [], settings({ afterRate: 0.08 }), "2026-12-24").rate).toBeNull();
  });

  it("基準期間と最新月の間で銘柄が変わったら比べない", () => {
    const result = analyze(points, [{ ym: 202604, reason: "基本銘柄の改正" }], settings(), "2026-12-24");
    expect(result.rate).toBeNull();
    expect(result.issues.join()).toContain("基本銘柄の改正");
  });

  it("単位が変わった月も条件の切り替わりとして扱う", () => {
    const mixed: PricePoint[] = [
      { ym: 202602, value: 100, unit: "円" },
      { ym: 202603, value: 0.5, unit: "割合" },
    ];
    expect(unitBreaks(mixed)).toHaveLength(1);
    const result = analyze(mixed, [], settings({ effectiveDate: null, baseFrom: 202602, baseTo: 202603 }), "2026-12-24");
    expect(result.base).toBeNull();
  });

  it("基準期間に実施後の月が入っていたら基準価格を出さない", () => {
    const result = analyze(points, [], settings({ baseFrom: 202603, baseTo: 202604 }), "2026-12-24");
    expect(result.base).toBeNull();
    expect(result.rate).toBeNull();
  });

  it("税率が範囲外なら計算しない", () => {
    const result = analyze(points, [], settings({ beforeRate: 8 }), "2026-12-24");
    expect(result.fullPrice).toBeNull();
    expect(result.rate).toBeNull();
    expect(result.issues.join()).toContain("税率");
  });
});
