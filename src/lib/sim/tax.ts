/**
 * 会社員（協会けんぽ加入）の手取りの試算（純粋関数）。
 *
 * 前提（すべて画面にも表示する）：
 * - 所得税は令和8年分（令和8年12月施行の改正後。国税庁タックスアンサー No.1199・No.1410・No.2260）
 * - 住民税は令和8年分の所得にかかる令和9年度分（総務省資料：給与所得控除は所得税と同じ、基礎控除は43万円のまま）
 * - 社会保険料は令和8年度の料率（協会けんぽ・厚生年金・雇用保険の一般の事業）を12か月分
 * - 配偶者の収入はなし、ほかの所得・控除（生命保険料控除、医療費控除、所得金額調整控除など）はなし
 */
import { CARE_RATE, CHILD_SUPPORT_RATE, GRADES, KENPO_RATES, PENSION_RATE } from "./kenpo-r8";

export const EMPLOYMENT_RATE = 0.005; // 一般の事業・労働者負担（令和8年度）
export const EMPLOYMENT_RATE_EMPLOYER = 0.0085;
export const RESIDENT_RATE = 0.1;
export const RESIDENT_PER_CAPITA = 5000; // 均等割（市町村3,000円＋道府県1,000円）＋森林環境税1,000円の標準額

export type SimInput = {
  /** 年収（給与の額面、賞与を含む） */
  annual: number;
  /** そのうち賞与の合計（年2回に分けて支給とみなす） */
  bonus: number;
  age: number;
  /** 都道府県コード（勤め先の事業所がある都道府県） */
  prefecture: string;
  /** 配偶者控除の対象となる配偶者がいるか */
  spouse: boolean;
  /** 一般の扶養親族（16〜18歳、23〜69歳） */
  dependents: number;
  /** 特定扶養親族（19〜22歳） */
  specificDependents: number;
  /** 16歳未満の子（控除はないが、住民税の非課税の判定に数える） */
  children: number;
};

/** 料率を変えて試すとき（指定しなければ令和8年度の料率） */
export type RateOverrides = {
  health?: number;
  pension?: number;
  employment?: number;
  resident?: number;
};

const floorTo = (value: number, unit: number) => Math.floor(value / unit) * unit;
/** 社会保険料の被保険者負担分の端数処理（50銭以下切り捨て、50銭超切り上げ） */
const roundPremium = (value: number) => Math.ceil(value - 0.5);

/** 給与所得（令和8年分・令和9年分。所得税法別表第五の4千円刻みも反映） */
export function employmentIncome(salary: number): number {
  if (salary < 741000) return 0;
  if (salary < 2191000) return salary - 740000;
  if (salary < 2193000) return 1451000;
  if (salary < 2196000) return 1453000;
  if (salary < 2200000) return 1456000;
  if (salary < 6600000) {
    const a = floorTo(salary, 4000);
    return a < 3600000 ? Math.floor(a * 0.7 - 80000) : Math.floor(a * 0.8 - 440000);
  }
  if (salary <= 8500000) return Math.floor(salary * 0.9 - 1100000);
  return salary - 1950000;
}

/** 所得税の基礎控除（令和8年分） */
export function basicDeductionIncomeTax(totalIncome: number): number {
  if (totalIncome <= 4890000) return 1040000;
  if (totalIncome <= 6550000) return 670000;
  if (totalIncome <= 23500000) return 620000;
  if (totalIncome <= 24000000) return 480000;
  if (totalIncome <= 24500000) return 320000;
  if (totalIncome <= 25000000) return 160000;
  return 0;
}

/** 住民税の基礎控除 */
export function basicDeductionResident(totalIncome: number): number {
  if (totalIncome <= 24000000) return 430000;
  if (totalIncome <= 24500000) return 290000;
  if (totalIncome <= 25000000) return 150000;
  return 0;
}

/** 配偶者控除（配偶者の所得なし、70歳未満）。[所得税, 住民税] */
export function spouseDeduction(totalIncome: number): [number, number] {
  if (totalIncome <= 9000000) return [380000, 330000];
  if (totalIncome <= 9500000) return [260000, 220000];
  if (totalIncome <= 10000000) return [130000, 110000];
  return [0, 0];
}

/** 所得税の速算表（平成27年分以後） */
export function incomeTaxBase(taxable: number): number {
  const brackets: [number, number, number][] = [
    [1949000, 0.05, 0],
    [3299000, 0.1, 97500],
    [6949000, 0.2, 427500],
    [8999000, 0.23, 636000],
    [17999000, 0.33, 1536000],
    [39999000, 0.4, 2796000],
    [Infinity, 0.45, 4796000],
  ];
  if (taxable <= 0) return 0;
  const [, rate, minus] = brackets.find(([limit]) => taxable <= limit) as [number, number, number];
  return Math.max(0, Math.floor(taxable * rate - minus));
}

/** 標準報酬月額（健康保険と厚生年金） */
export function standardMonthly(monthlyPay: number): { health: number; pension: number } {
  const health = [...GRADES].reverse().find((g) => monthlyPay >= g.lower) ?? GRADES[0];
  const pensionGrades = GRADES.filter((g) => g.pension);
  const pension = [...pensionGrades].reverse().find((g) => monthlyPay >= g.lower) ?? pensionGrades[0];
  return { health: health.monthly, pension: pension.monthly };
}

export type SimResult = {
  healthRate: number;
  monthlyStandard: { health: number; pension: number };
  /** 年額（被保険者負担） */
  health: number;
  care: number;
  childSupport: number;
  pension: number;
  employment: number;
  social: number;
  employmentIncome: number;
  incomeTaxable: number;
  incomeTax: number;
  residentTaxable: number;
  residentIncomeLevy: number;
  residentPerCapita: number;
  residentTax: number;
  takeHome: number;
  /** (社会保険料＋税) ÷ 年収 */
  burdenRate: number;
  /** 会社が負担する社会保険料（年額の概算） */
  employerSocial: number;
  /** (本人と会社の社会保険料＋税) ÷ (年収＋会社負担) */
  totalBurdenRate: number;
};

export function simulate(input: SimInput, overrides: RateOverrides = {}): SimResult {
  const annual = Math.max(0, Math.round(input.annual));
  const bonus = Math.min(Math.max(0, Math.round(input.bonus)), annual);
  const prefectureRate = KENPO_RATES.find((r) => r.code === input.prefecture)?.health ?? KENPO_RATES[12].health;
  const healthRate = overrides.health ?? prefectureRate;
  const pensionRate = overrides.pension ?? PENSION_RATE;
  const employmentRate = overrides.employment ?? EMPLOYMENT_RATE;
  const residentRate = overrides.resident ?? RESIDENT_RATE;
  const careApplies = input.age >= 40 && input.age < 65;

  // 社会保険料（月額×12 ＋ 賞与2回）
  const monthlyPay = (annual - bonus) / 12;
  const std = standardMonthly(monthlyPay);
  const perBonus = floorTo(bonus / 2, 1000);
  const bonusHealthBase = Math.min(perBonus * 2, 5730000);
  const bonusPensionBase = Math.min(perBonus, 1500000) * 2;
  const premium = (base: number, rate: number) => roundPremium((base * rate) / 2);
  const health = premium(std.health, healthRate) * 12 + premium(bonusHealthBase, healthRate);
  const care = careApplies ? premium(std.health, CARE_RATE) * 12 + premium(bonusHealthBase, CARE_RATE) : 0;
  const childSupport = premium(std.health, CHILD_SUPPORT_RATE) * 12 + premium(bonusHealthBase, CHILD_SUPPORT_RATE);
  const pension = annual > 0 ? premium(std.pension, pensionRate) * 12 + premium(bonusPensionBase, pensionRate) : 0;
  const employment = Math.round(annual * employmentRate);
  const social = annual > 0 ? health + care + childSupport + pension + employment : 0;

  // 所得税（令和8年分）
  const income = employmentIncome(annual);
  const [spouseIT, spouseRT] = input.spouse ? spouseDeduction(income) : [0, 0];
  const incomeTaxable = Math.max(
    0,
    floorTo(
      income - social - basicDeductionIncomeTax(income) - spouseIT - input.dependents * 380000 - input.specificDependents * 630000,
      1000
    )
  );
  const incomeTax = floorTo(Math.floor(incomeTaxBase(incomeTaxable) * 1.021), 100);

  // 住民税（令和8年分の所得 → 令和9年度分）。非課税の判定は1級地の基準
  const household = 1 + (input.spouse ? 1 : 0) + input.dependents + input.specificDependents + input.children;
  const levyExempt = income <= (household > 1 ? 350000 * household + 420000 : 450000);
  const perCapitaExempt = income <= (household > 1 ? 350000 * household + 310000 : 450000);
  const residentTaxable = Math.max(
    0,
    floorTo(
      income - social - basicDeductionResident(income) - spouseRT - input.dependents * 330000 - input.specificDependents * 450000,
      1000
    )
  );
  // 調整控除（人的控除の差額。合計所得2,500万円以下）
  const gap = 50000 + (input.spouse && spouseIT > 0 ? 50000 : 0) + input.dependents * 50000 + input.specificDependents * 180000;
  const adjustment =
    income > 25000000
      ? 0
      : residentTaxable <= 2000000
        ? Math.min(gap, residentTaxable) * 0.05
        : Math.max(gap - (residentTaxable - 2000000), 50000) * 0.05;
  const residentIncomeLevy = levyExempt
    ? 0
    : floorTo(Math.max(0, residentTaxable * residentRate - adjustment), 100);
  const residentPerCapita = perCapitaExempt ? 0 : RESIDENT_PER_CAPITA;
  const residentTax = residentIncomeLevy + residentPerCapita;

  const takeHome = annual - social - incomeTax - residentTax;
  const employerSocial =
    annual > 0
      ? Math.round(
          std.health * 12 * (healthRate + (careApplies ? CARE_RATE : 0) + CHILD_SUPPORT_RATE) / 2 +
            bonusHealthBase * (healthRate + (careApplies ? CARE_RATE : 0) + CHILD_SUPPORT_RATE) / 2 +
            (std.pension * 12 + bonusPensionBase) * pensionRate / 2 +
            annual * EMPLOYMENT_RATE_EMPLOYER
        )
      : 0;
  const burden = social + incomeTax + residentTax;
  return {
    healthRate,
    monthlyStandard: std,
    health,
    care,
    childSupport,
    pension,
    employment,
    social,
    employmentIncome: income,
    incomeTaxable,
    incomeTax,
    residentTaxable,
    residentIncomeLevy,
    residentPerCapita,
    residentTax,
    takeHome,
    burdenRate: annual > 0 ? burden / annual : 0,
    employerSocial,
    totalBurdenRate: annual > 0 ? (burden + employerSocial) / (annual + employerSocial) : 0,
  };
}
