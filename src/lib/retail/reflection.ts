/**
 * 消費税の減税が、税込価格の値下がりにどれだけ表れたかを計算する（外部に依存しない関数）。
 *
 * 全額反映した場合の税込価格 = 基準価格 × (1 + 減税後税率) ÷ (1 + 減税前税率)
 * 単純比較による反映率(%) = (基準価格 − 実際の価格) ÷ (基準価格 − 全額反映した場合の価格) × 100
 *
 * 税率は小数で受け取る（8% は 0.08）。反映率は 0〜100% に丸めない。
 */

export type PricePoint = {
  ym: number;
  value: number | null;
  note?: string | null;
  unit?: string | null;
};

export type TaxSettings = {
  /** 減税の実施日（YYYY-MM-DD）。未設定なら null */
  effectiveDate: string | null;
  /** 減税前の税率（小数。8% なら 0.08） */
  beforeRate: number;
  /** 減税後の税率（小数） */
  afterRate: number;
  /** 選んだ品目を減税の対象として計算するか */
  targeted: boolean;
  /** 基準期間（YYYYMM）。未設定なら実施日の直前3か月（実施日がなければ最新の3か月） */
  baseFrom: number | null;
  baseTo: number | null;
  /** 比べる月（YYYYMM）。未設定なら実施後で価格のある最新の月 */
  compareYm?: number | null;
};

/** 銘柄・単位などの条件が切り替わる月（その月から新しい条件） */
export type ConditionBreak = { ym: number; reason: string };

export type MonthPhase = "before" | "transition" | "after";

/** 202603 + 1 → 202604 */
export function addMonths(ym: number, months: number): number {
  const index = Math.floor(ym / 100) * 12 + (ym % 100) - 1 + months;
  return Math.floor(index / 12) * 100 + (index % 12) + 1;
}

/** "2026-04-01" → { ym: 202604, day: 1 }。形が違えば null */
export function parseDate(value: string | null | undefined): { ym: number; day: number } | null {
  const match = value?.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return null;
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  return { ym: year * 100 + month, day };
}

/**
 * 月を実施日の前・後に分ける。
 * 実施日が月の途中なら、その月の調査価格には前後が混ざりうるので「移行月」として比較に使わない。
 */
export function phaseOf(ym: number, effectiveDate: string | null): MonthPhase | null {
  const date = parseDate(effectiveDate);
  if (!date) return null;
  if (ym < date.ym) return "before";
  if (ym === date.ym && date.day > 1) return "transition";
  return "after";
}

export function fullReflectionPrice(base: number, beforeRate: number, afterRate: number): number {
  return (base * (1 + afterRate)) / (1 + beforeRate);
}

/** 反映率(%)。分母がゼロ（税率が変わらない・基準価格がゼロ）のときは null＝算出対象外 */
export function reflectionRate(base: number, actual: number, full: number): number | null {
  const denominator = base - full;
  if (Math.abs(denominator) < 1e-9) return null;
  return ((base - actual) / denominator) * 100;
}

/** 下落率(%)。値下がりをプラスで表す */
export function dropRate(base: number, price: number): number | null {
  if (base === 0) return null;
  return ((base - price) / base) * 100;
}

export function validRate(rate: number): boolean {
  return Number.isFinite(rate) && rate >= 0 && rate < 1;
}

/** 条件の切り替わりで区切った番号（同じ番号どうしだけ比べられる） */
export function segmentOf(ym: number, breaks: readonly ConditionBreak[]): number {
  return breaks.filter((item) => item.ym <= ym).length;
}

/** 値の単位が前の月と違えば、その月を切り替わりとする */
export function unitBreaks(points: readonly PricePoint[]): ConditionBreak[] {
  const breaks: ConditionBreak[] = [];
  let previous: string | null = null;
  for (const point of points) {
    if (point.value == null || !point.unit) continue;
    if (previous != null && point.unit !== previous) {
      breaks.push({ ym: point.ym, reason: `表示単位が「${previous}」から「${point.unit}」に変わりました` });
    }
    previous = point.unit;
  }
  return breaks;
}

export type BasePeriod = { from: number; to: number; auto: boolean };

/** 基準期間を決める（指定がなければ実施日の直前3か月。実施日がない・まだ先なら、値のある最新の3か月） */
export function resolveBasePeriod(points: readonly PricePoint[], settings: TaxSettings): BasePeriod | null {
  if (settings.baseFrom != null && settings.baseTo != null) {
    const [from, to] = settings.baseFrom <= settings.baseTo
      ? [settings.baseFrom, settings.baseTo]
      : [settings.baseTo, settings.baseFrom];
    return { from, to, auto: false };
  }
  const date = parseDate(settings.effectiveDate);
  const latest = [...points].reverse().find((point) => point.value != null);
  // 実施日の直前の月。まだ調査結果がない（実施日が先の）ときは、値のある最新の月まで
  const beforeEffective = date ? addMonths(date.ym, -1) : null;
  const to =
    beforeEffective != null && (!latest || beforeEffective <= latest.ym) ? beforeEffective : latest?.ym ?? beforeEffective;
  if (to == null) return null;
  return { from: addMonths(to, -2), to, auto: true };
}

export type Analysis = {
  /** simulation: 実績の反映率は出さない（実施日が未設定・実施前・実施後の調査結果がない） */
  mode: "simulation" | "actual";
  simulationReason: string | null;
  basePeriod: BasePeriod | null;
  base: { value: number; months: number; missingMonths: number[] } | null;
  latest: { ym: number; value: number } | null;
  fullPrice: number | null;
  actualDrop: number | null;
  expectedDrop: number | null;
  rate: number | null;
  /** 算出対象外・注意の理由 */
  issues: string[];
  chart: { ym: number; actual: number | null; full: number | null; phase: MonthPhase | null; note: string | null }[];
};

/**
 * 実際の価格と、全額反映した場合の価格を比べる。
 * today は "YYYY-MM-DD"（日本時間の今日）。実施日が今日より後なら実施前として扱う。
 */
export function analyze(
  points: readonly PricePoint[],
  breaks: readonly ConditionBreak[],
  settings: TaxSettings,
  today: string
): Analysis {
  const issues: string[] = [];
  const allBreaks = [...breaks, ...unitBreaks(points)].sort((a, b) => a.ym - b.ym);
  const date = parseDate(settings.effectiveDate);
  const ratesOk = validRate(settings.beforeRate) && validRate(settings.afterRate);
  if (!ratesOk) issues.push("税率は 0% 以上 100% 未満で入力してください。");

  const basePeriod = resolveBasePeriod(points, settings);
  const inBase = basePeriod
    ? points.filter((point) => point.ym >= basePeriod.from && point.ym <= basePeriod.to)
    : [];
  const baseValues = inBase.filter((point): point is PricePoint & { value: number } => point.value != null);
  const missingMonths: number[] = [];
  if (basePeriod) {
    for (let ym = basePeriod.from; ym <= basePeriod.to; ym = addMonths(ym, 1)) {
      if (!baseValues.some((point) => point.ym === ym)) missingMonths.push(ym);
    }
  }
  let base: Analysis["base"] = null;
  if (baseValues.length === 0) {
    issues.push("基準期間に価格のある月がありません。基準期間を変えてください。");
  } else {
    const segments = new Set(baseValues.map((point) => segmentOf(point.ym, allBreaks)));
    if (segments.size > 1) {
      const crossing = allBreaks.filter((item) => item.ym > baseValues[0].ym && item.ym <= baseValues[baseValues.length - 1].ym);
      issues.push(
        `基準期間の途中で調査の条件が変わっているため、平均できません（${crossing.map((item) => `${formatYm(item.ym)}: ${item.reason}`).join("／")}）。`
      );
    } else {
      base = {
        value: baseValues.reduce((sum, point) => sum + point.value, 0) / baseValues.length,
        months: baseValues.length,
        missingMonths,
      };
    }
  }
  if (date && basePeriod && basePeriod.to >= date.ym) {
    issues.push("基準期間に実施日以後（移行月を含む）の月が入っています。実施前の月を選んでください。");
    base = null;
  }

  const fullPrice = base && ratesOk ? fullReflectionPrice(base.value, settings.beforeRate, settings.afterRate) : null;
  if (!settings.targeted) {
    issues.push("この品目は減税の対象外として計算しています（税率が変わらないため、反映率は算出対象外）。");
  }
  const effectiveFull = !base || !ratesOk ? null : settings.targeted ? fullPrice : base.value;
  const expectedDrop = base && effectiveFull != null ? dropRate(base.value, effectiveFull) : null;

  let simulationReason: string | null = null;
  if (!date) simulationReason = "減税の実施日が未設定です";
  else if (settings.effectiveDate! > today) simulationReason = "実施日より前のため、実績の反映率は表示しません";
  const after = date
    ? points.filter((point) => phaseOf(point.ym, settings.effectiveDate) === "after")
    : [];
  const latestAfter =
    settings.compareYm != null
      ? (after.find((point) => point.ym === settings.compareYm && point.value != null) ?? null)
      : ([...after].reverse().find((point) => point.value != null) ?? null);
  if (date && settings.compareYm != null && !latestAfter) {
    issues.push(`比較月（${formatYm(settings.compareYm)}）は実施後で価格のある月ではありません。`);
  }
  if (!simulationReason && !latestAfter && settings.compareYm == null) {
    simulationReason = "実施日以後の調査結果がまだありません";
  }

  let latest: Analysis["latest"] = null;
  let rate: number | null = null;
  let actualDrop: number | null = null;
  if (!simulationReason && settings.compareYm != null && !latestAfter) {
    // 比較月の指定が使えないときは、実績の数値を出さない
  } else if (!simulationReason && latestAfter && latestAfter.value != null) {
    latest = { ym: latestAfter.ym, value: latestAfter.value };
    if (base && effectiveFull != null) {
      const baseSegment = segmentOf(baseValues[baseValues.length - 1].ym, allBreaks);
      if (segmentOf(latest.ym, allBreaks) !== baseSegment) {
        const crossing = allBreaks.filter((item) => item.ym > baseValues[baseValues.length - 1].ym && item.ym <= latest!.ym);
        issues.push(
          `基準期間と${formatYm(latest.ym)}の間で調査の条件が変わったため、そのまま比べられません（${crossing.map((item) => `${formatYm(item.ym)}: ${item.reason}`).join("／")}）。`
        );
      } else {
        actualDrop = dropRate(base.value, latest.value);
        rate = reflectionRate(base.value, latest.value, effectiveFull);
      }
    }
  } else {
    const latestAny = [...points].reverse().find((point) => point.value != null);
    if (latestAny && latestAny.value != null) latest = { ym: latestAny.ym, value: latestAny.value };
  }

  const fullFrom = date ? (date.day > 1 ? addMonths(date.ym, 1) : date.ym) : null;
  const chart = points.map((point) => ({
    ym: point.ym,
    actual: point.value,
    full:
      effectiveFull != null && fullFrom != null && point.ym >= fullFrom ? round2(effectiveFull) : null,
    phase: phaseOf(point.ym, settings.effectiveDate),
    note: point.note ?? null,
  }));

  return {
    mode: simulationReason ? "simulation" : "actual",
    simulationReason,
    basePeriod,
    base,
    latest,
    fullPrice: effectiveFull,
    actualDrop,
    expectedDrop,
    rate,
    issues,
    chart,
  };
}

const round2 = (value: number) => Math.round(value * 100) / 100;

export function formatYm(ym: number): string {
  return `${Math.floor(ym / 100)}年${ym % 100}月`;
}
