/**
 * 期間の表し方（stat_values.period）。
 * 月次は "2026-10"、四半期は "2026Q3"、暦年は "2026"、年度は "FY2026"。
 */
export function monthPeriod(year: number, month: number): string {
  return `${year}-${String(month).padStart(2, "0")}`;
}

export function parseMonthPeriod(period: string): { year: number; month: number } | null {
  const match = /^(\d{4})-(\d{2})$/.exec(period);
  return match ? { year: Number(match[1]), month: Number(match[2]) } : null;
}

/** "2026-10" → 202610（既存の ym 形式） */
export function periodToYm(period: string): number | null {
  const parsed = parseMonthPeriod(period);
  return parsed ? parsed.year * 100 + parsed.month : null;
}

export function ymToPeriod(ym: number): string {
  return monthPeriod(Math.floor(ym / 100), ym % 100);
}

/** 和暦の元年 → 西暦 */
const ERAS: Record<string, number> = { 令和: 2018, 平成: 1988, 昭和: 1925 };

export function eraToYear(era: string, year: number): number | null {
  const offset = ERAS[era];
  return offset == null ? null : offset + year;
}

/** 202610 を months か月ずらす（負なら過去へ） */
export function shiftYm(ym: number, months: number): number {
  const total = Math.floor(ym / 100) * 12 + (ym % 100) - 1 + months;
  return Math.floor(total / 12) * 100 + (total % 12) + 1;
}
