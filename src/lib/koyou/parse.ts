/** 労働力調査（長期時系列）と一般職業紹介状況の Excel を読む（純粋関数） */
import { eraToYear, monthPeriod } from "../stats/period";
import { findPrefectureCode } from "../stats/prefectures";

export type Cell = string | number | null | undefined;
export type Observation = { period: string; dimension: string; value: number };

const normalize = (value: Cell) => String(value ?? "").normalize("NFKC").replace(/\s+/g, "");
const num = (value: Cell) => (typeof value === "number" && Number.isFinite(value) ? value : null);

/** "昭和28年" "令和元年" "1953" "1953年" → 1953 */
export function parseYearCell(value: Cell): number | null {
  if (typeof value === "number" && value > 1900 && value < 2200) return value;
  const text = normalize(value);
  const western = /^(\d{4})年?$/.exec(text);
  if (western) return Number(western[1]);
  const era = /^(昭和|平成|令和)(\d+|元)年$/.exec(text);
  if (era) return eraToYear(era[1], era[2] === "元" ? 1 : Number(era[2]));
  return null;
}

const monthOf = (value: Cell) => {
  const match = /^(\d{1,2})月$/.exec(normalize(value));
  const month = match ? Number(match[1]) : null;
  return month && month >= 1 && month <= 12 ? month : null;
};

/** 労働力調査 長期時系列表1 a-1（季節調整値シート）の列 */
export const LFS_MAIN_KEYS = ["labourForce", "employed", "employees", "unemployed", "notInLabourForce", "unemploymentRate"] as const;
const LFS_MAIN_LABELS = ["労働力人口", "就業者", "雇用者", "完全失業者", "非労働力人口", "完全失業率"];

/**
 * 「男女計」の列が左から groups の順に並ぶ表を読む（各グループは 男女計・男・女 の3列）。
 * 年は1列目（和暦か西暦。空なら前の行と同じ）、月は2列目。
 */
function parseLfs(rows: Cell[][], groups: readonly string[], labels: readonly string[]) {
  const headerRow = rows.findIndex((row) => row.filter((cell) => normalize(cell) === "男女計").length === groups.length);
  if (headerRow < 0) return null;
  const totals = rows[headerRow].map((cell, col) => (normalize(cell) === "男女計" ? col : -1)).filter((col) => col >= 0);
  // 見出しの文字がそれぞれのグループの範囲にあることを確かめる
  const headerText = rows.slice(0, headerRow).map((row) => row.map(normalize));
  for (let i = 0; i < labels.length; i++) {
    const from = totals[i] - 1;
    const to = (totals[i + 1] ?? totals[i] + 3) - 1;
    const found = headerText.some((row) => row.slice(Math.max(0, from), to + 1).some((cell) => cell.startsWith(labels[i])));
    if (!found) return null;
  }
  const result: Observation[] = [];
  let year: number | null = null;
  for (const row of rows.slice(headerRow + 1)) {
    const y = parseYearCell(row[0]);
    if (y != null) year = y;
    const month = monthOf(row[1]);
    if (year == null || month == null) continue;
    const period = monthPeriod(year, month);
    groups.forEach((key, i) => {
      const col = totals[i];
      [["", col], ["male", col + 1], ["female", col + 2]].forEach(([dimension, c]) => {
        const value = num(row[c as number]);
        if (value != null) result.push({ period, dimension: `${key}${dimension ? `|${dimension}` : ""}`, value });
      });
    });
  }
  return result.length ? result : null;
}

export function parseLfsMain(rows: Cell[][]) {
  return parseLfs(rows, LFS_MAIN_KEYS, LFS_MAIN_LABELS);
}

export function parseLfsRegular(rows: Cell[][]) {
  return parseLfs(rows, ["regular", "nonRegular"], ["正規の職員・従業員", "非正規の職員・従業員"]);
}

/**
 * 一般職業紹介状況 第2表・第3表（求人倍率）の季節調整値。
 * 見出しの「季節調整値」の列のうち、月（1月〜12月）の列だけを使う。
 */
export function parseJobRatio(rows: Cell[][]): Observation[] | null {
  const kindRow = rows.findIndex((row) => row.some((cell) => normalize(cell) === "季節調整値"));
  if (kindRow < 0) return null;
  const monthRow = rows[kindRow + 1] ?? [];
  const columns: { col: number; month: number }[] = [];
  rows[kindRow].forEach((cell, col) => {
    const month = monthOf(monthRow[col]);
    if (normalize(cell) === "季節調整値" && month) columns.push({ col, month });
  });
  if (columns.length !== 12) return null;
  const result: Observation[] = [];
  for (const row of rows.slice(kindRow + 2)) {
    const year = parseYearCell(row[0]);
    if (year == null) continue;
    for (const { col, month } of columns) {
      const value = num(row[col]);
      if (value != null) result.push({ period: monthPeriod(year, month), dimension: "", value });
    }
  }
  return result.length ? result : null;
}

/** 第11表（都道府県別、季節調整値のシート）。列は全国・北海道…沖縄県 */
export function parsePrefectureRatio(rows: Cell[][], fromYear = 2000): Observation[] | null {
  const headerRow = rows.findIndex((row) => row.some((cell) => normalize(cell) === "全国"));
  if (headerRow < 0) return null;
  const columns = rows[headerRow]
    .map((cell, col) => ({ col, label: normalize(cell) }))
    .map(({ col, label }) => ({ col, code: label === "全国" ? "" : findPrefectureCode(label) }))
    .filter((c): c is { col: number; code: string } => c.code != null);
  if (columns.length !== 48) return null;
  const result: Observation[] = [];
  for (const row of rows.slice(headerRow + 1)) {
    const year = parseYearCell(row[0]);
    const month = monthOf(row[2]);
    if (year == null || month == null || year < fromYear) continue;
    for (const { col, code } of columns) {
      const value = num(row[col]);
      if (value != null) result.push({ period: monthPeriod(year, month), dimension: code, value });
    }
  }
  return result.length ? result : null;
}

/** e-Stat のファイル一覧から、表番号に合う Excel の statInfId を探す（1つの表は1つの article にまとまっている） */
export function findEstatFile(html: string, tableNo: string): string | null {
  for (const article of html.split(/<article\b/).slice(1)) {
    const text = article.replace(/&nbsp;/g, " ");
    const no = /表番号\s*<\/span>\s*<span>([^<]+)<\/span>/.exec(text)?.[1]?.trim();
    if (no !== tableNo) continue;
    const id = /file-download\?statInfId=(\d+)&(?:amp;)?fileKind=0/.exec(text)?.[1];
    if (id) return id;
  }
  return null;
}
