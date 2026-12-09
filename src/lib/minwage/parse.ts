/** 地域別最低賃金の改定状況（Excel）を読む（純粋関数） */
import { eraToYear } from "../stats/period";
import { findPrefectureCode } from "../stats/prefectures";

export type Cell = string | number | null | undefined;

export type MinWageRow = {
  /** 年度（西暦） */
  fiscalYear: number;
  /** 都道府県コード（"01"〜"47"） */
  prefecture: string;
  /** 時間額（円） */
  amount: number;
  /** 発効日 "2026-10-01"（不明なら null） */
  effective: string | null;
};

export type MinWageHistory = {
  rows: MinWageRow[];
  /** 年度 → 全国加重平均額（厚生労働省の公表値） */
  national: Map<number, number>;
};

const normalize = (value: Cell) => String(value ?? "").normalize("NFKC").replace(/\s+/g, "");

/** Excel の日付（1900年基準の通し番号）を "YYYY-MM-DD" に */
export function excelDate(serial: Cell): string | null {
  if (typeof serial !== "number" || !Number.isFinite(serial) || serial < 1) return null;
  const date = new Date(Date.UTC(1899, 11, 30) + Math.round(serial) * 86400000);
  return date.toISOString().slice(0, 10);
}

/** "令和８年度" "平成14年度" → 西暦の年度 */
export function parseFiscalYear(label: Cell): number | null {
  const match = /^(令和|平成)(\d+|元)年度$/.exec(normalize(label));
  if (!match) return null;
  return eraToYear(match[1], match[2] === "元" ? 1 : Number(match[2]));
}

/**
 * 1行目に年度、2行目に「改定額(円)」「発効年月日」、3行目からが都道府県、
 * 最後に「全国加重平均額」の行がある形を読む。形が違えば null。
 */
export function parseMinWageHistory(rows: Cell[][]): MinWageHistory | null {
  const headerIndex = rows.findIndex((row) => normalize(row[0]) === "年度");
  if (headerIndex < 0) return null;
  const header = rows[headerIndex];
  const kinds = rows[headerIndex + 1] ?? [];
  const years: { col: number; fiscalYear: number }[] = [];
  header.forEach((cell, col) => {
    const fiscalYear = parseFiscalYear(cell);
    if (fiscalYear != null && normalize(kinds[col]).startsWith("改定額")) years.push({ col, fiscalYear });
  });
  if (years.length === 0) return null;

  const result: MinWageRow[] = [];
  const national = new Map<number, number>();
  for (const row of rows.slice(headerIndex + 2)) {
    const label = normalize(row[0]);
    if (label === "全国加重平均額") {
      for (const { col, fiscalYear } of years) {
        if (typeof row[col] === "number") national.set(fiscalYear, row[col] as number);
      }
      continue;
    }
    const prefecture = findPrefectureCode(label);
    if (!prefecture) continue;
    for (const { col, fiscalYear } of years) {
      const amount = row[col];
      if (typeof amount !== "number") continue;
      result.push({ fiscalYear, prefecture, amount, effective: excelDate(row[col + 1]) });
    }
  }
  const prefectures = new Set(result.map((row) => row.prefecture));
  if (prefectures.size !== 47 || national.size === 0) return null;
  return { rows: result, national };
}

/** 単純平均・中央値（独自計算。厚生労働省の公表値ではない） */
export function summarize(amounts: readonly number[]) {
  if (amounts.length === 0) return null;
  const sorted = [...amounts].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  const median = sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
  const mean = sorted.reduce((sum, value) => sum + value, 0) / sorted.length;
  return { min: sorted[0], max: sorted[sorted.length - 1], mean, median, gap: sorted[sorted.length - 1] - sorted[0] };
}
