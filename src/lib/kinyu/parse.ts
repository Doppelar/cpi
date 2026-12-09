/** 日本銀行 時系列統計 API と、財務省「国債金利情報」CSV を読む（純粋関数） */
import { eraToYear, monthPeriod } from "../stats/period";

export type DatedValue = { date: number; value: number };

/** 日本銀行 API（getDataCode）の JSON から、系列コード → 値の一覧 */
export function parseBojResponse(json: unknown): Record<string, DatedValue[]> {
  const result: Record<string, DatedValue[]> = {};
  const set = (json as { RESULTSET?: unknown[] })?.RESULTSET;
  if (!Array.isArray(set)) throw new Error("日本銀行 API の応答の形式が想定と違います");
  for (const item of set as { SERIES_CODE?: string; VALUES?: { SURVEY_DATES?: number[]; VALUES?: (number | null)[] } }[]) {
    if (!item.SERIES_CODE || !item.VALUES) continue;
    const dates = item.VALUES.SURVEY_DATES ?? [];
    const values = item.VALUES.VALUES ?? [];
    result[item.SERIES_CODE] = dates
      .map((date, i) => ({ date: Number(date), value: values[i] }))
      .filter((p): p is DatedValue => typeof p.value === "number" && Number.isFinite(p.value));
  }
  return result;
}

/** 202611（月次）→ "2026-11"、20261207（日次）→ "2026-12-07" */
export function bojPeriod(date: number): string | null {
  const text = String(date);
  if (/^\d{6}$/.test(text)) return monthPeriod(Number(text.slice(0, 4)), Number(text.slice(4)));
  if (/^\d{8}$/.test(text)) return `${text.slice(0, 4)}-${text.slice(4, 6)}-${text.slice(6)}`;
  return null;
}

/** 四半期の系列（202602 = 2026年4-6月期）→ "2026Q2" */
export function bojQuarterPeriod(date: number): string | null {
  const match = /^(\d{4})0([1-4])$/.exec(String(date));
  return match ? `${match[1]}Q${match[2]}` : null;
}

/** 日次の値を月平均にする（このサイトでの計算）。count はその月の日数 */
export function monthlyAverage(points: readonly DatedValue[]): { period: string; value: number; count: number }[] {
  const byMonth = new Map<string, number[]>();
  for (const p of points) {
    const text = String(p.date);
    if (text.length !== 8) continue;
    const period = `${text.slice(0, 4)}-${text.slice(4, 6)}`;
    byMonth.set(period, [...(byMonth.get(period) ?? []), p.value]);
  }
  return [...byMonth.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([period, values]) => ({
      period,
      value: Math.round((values.reduce((s, v) => s + v, 0) / values.length) * 1000) / 1000,
      count: values.length,
    }));
}

const ERA_LETTERS: Record<string, string> = { S: "昭和", H: "平成", R: "令和" };

/** "R8.11.30" "S49.9.24" → 20261130 */
export function parseWarekiDate(text: string): number | null {
  const match = /^([SHR])(\d+)\.(\d{1,2})\.(\d{1,2})$/.exec(text.trim());
  if (!match) return null;
  const year = eraToYear(ERA_LETTERS[match[1]], Number(match[2]));
  if (year == null) return null;
  return year * 10000 + Number(match[3]) * 100 + Number(match[4]);
}

/**
 * 財務省「国債金利情報」（jgbcm_all.csv）。1行目が題名、2行目が見出し（基準日,1年,2年,…）。
 * 年限 → 日次の利回り（%）。"-" は欠測。
 */
export function parseJgbCsv(text: string, terms: readonly string[]): Record<string, DatedValue[]> | null {
  const lines = text.replace(/^﻿/, "").split(/\r?\n/).map((line) => line.split(","));
  const headerIndex = lines.findIndex((cells) => cells[0]?.trim() === "基準日");
  if (headerIndex < 0) return null;
  const header = lines[headerIndex].map((cell) => cell.trim());
  const columns = terms.map((term) => ({ term, col: header.indexOf(term) }));
  if (columns.some((c) => c.col < 0)) return null;
  const result: Record<string, DatedValue[]> = Object.fromEntries(terms.map((t) => [t, []]));
  for (const cells of lines.slice(headerIndex + 1)) {
    const date = parseWarekiDate(cells[0] ?? "");
    if (date == null) continue;
    for (const { term, col } of columns) {
      const value = Number(cells[col]);
      if (cells[col]?.trim() && cells[col].trim() !== "-" && Number.isFinite(value)) result[term].push({ date, value });
    }
  }
  return result;
}
