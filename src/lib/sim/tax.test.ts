import { describe, expect, it } from "vitest";
import {
  basicDeductionIncomeTax,
  employmentIncome,
  incomeTaxBase,
  simulate,
  standardMonthly,
} from "./tax";

const base = { bonus: 0, age: 35, prefecture: "13", spouse: false, dependents: 0, specificDependents: 0, children: 0 };

describe("給与所得（令和8年分）", () => {
  it("最低保障額74万円と、別表第五の4千円刻み", () => {
    expect(employmentIncome(700000)).toBe(0);
    expect(employmentIncome(1500000)).toBe(760000);
    expect(employmentIncome(2192000)).toBe(1451000);
    expect(employmentIncome(5000000)).toBe(3560000);
    expect(employmentIncome(5001999)).toBe(3560000);
    expect(employmentIncome(3000000)).toBe(2020000);
    expect(employmentIncome(8000000)).toBe(6100000);
    expect(employmentIncome(10000000)).toBe(8050000);
  });
});

describe("基礎控除・税率表", () => {
  it("所得税の基礎控除（令和8年分）", () => {
    expect(basicDeductionIncomeTax(3560000)).toBe(1040000);
    expect(basicDeductionIncomeTax(5000000)).toBe(670000);
    expect(basicDeductionIncomeTax(8050000)).toBe(620000);
  });
  it("速算表（国税庁の例：700万円 → 974,000円）", () => {
    expect(incomeTaxBase(7000000)).toBe(974000);
    expect(incomeTaxBase(1796000)).toBe(89800);
  });
  it("標準報酬月額", () => {
    expect(standardMonthly(416667)).toEqual({ health: 410000, pension: 410000 });
    expect(standardMonthly(50000)).toEqual({ health: 58000, pension: 88000 });
    expect(standardMonthly(2000000)).toEqual({ health: 1390000, pension: 650000 });
  });
});

describe("simulate", () => {
  it("年収500万円・東京・35歳・単身・賞与なし（手計算と一致）", () => {
    const r = simulate({ ...base, annual: 5000000 });
    // 健康保険 410,000×(9.85%)/2=20,192.5→20,192、支援金 410,000×0.23%/2=471.5→471、年金 410,000×18.3%/2=37,515
    expect(r.health).toBe(20192 * 12);
    expect(r.childSupport).toBe(471 * 12);
    expect(r.pension).toBe(37515 * 12);
    expect(r.employment).toBe(25000);
    expect(r.care).toBe(0);
    expect(r.social).toBe(242304 + 5652 + 450180 + 25000);
    // 所得税：3,560,000−723,136−1,040,000＝1,796,864 → 1,796,000 ×5%＝89,800 ×1.021＝91,685 → 91,600
    expect(r.incomeTaxable).toBe(1796000);
    expect(r.incomeTax).toBe(91600);
    // 住民税：3,560,000−723,136−430,000＝2,406,864 → 2,406,000 ×10%−調整控除2,500＝238,100、均等割5,000
    expect(r.residentTax).toBe(243100);
    expect(r.takeHome).toBe(5000000 - 723136 - 91600 - 243100);
  });
  it("40歳以上は介護保険料がかかる", () => {
    expect(simulate({ ...base, annual: 5000000, age: 45 }).care).toBe(3321 * 12);
  });
  it("料率を変えると手取りが変わる", () => {
    const now = simulate({ ...base, annual: 5000000 });
    const higher = simulate({ ...base, annual: 5000000 }, { health: 0.11 });
    expect(higher.health).toBeGreaterThan(now.health);
    expect(higher.takeHome).toBeLessThan(now.takeHome);
  });
  it("年収が低いと税はかからない", () => {
    const r = simulate({ ...base, annual: 1000000 });
    expect(r.incomeTax).toBe(0);
    expect(r.residentTax).toBe(0);
  });
});
