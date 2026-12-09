/**
 * 毎月勤労統計調査の Excel を読む（純粋関数）。
 * 時系列表（第1表 賃金指数・第2表 労働時間指数）と、その月の実数（第1表 給与額・第2表 労働時間）。
 */
import { WAGE_SECTIONS, HOURS_SECTIONS } from "../stats/catalog";
import { eraToYear, monthPeriod } from "../stats/period";

export type Cell = string | number | null | undefined;

export function normalize(value: Cell): string {
  return String(value ?? "").normalize("NFKC").replace(/\s+/g, "");
}

const toNumber = (value: Cell): number | null => {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  const text = normalize(value);
  if (text === "" || /^[-‐―ー…・*x]+$/i.test(text)) return null;
  const parsed = Number(text.replace(/,/g, ""));
  return Number.isFinite(parsed) ? parsed : null;
};

export type WorkerKey = "all" | "general" | "part";

export type IndexRow = {
  /** "2026-10"（月）または "2025"（暦年） */
  period: string;
  section: string;
  worker: WorkerKey;
  index: number | null;
  yoy: number | null;
  /** 実質前年比（賃金のみ） */
  realYoy: number | null;
  preliminary: boolean;
};

type Columns = Record<WorkerKey, { index: number; yoy: number; real: number | null }>;

/** 見出しの行から、就業形態ごとの列の位置を決める */
function findColumns(rows: Cell[][], withReal: boolean): Columns | null {
  const head = rows.slice(0, 12);
  const columnOf = (label: string) => {
    for (const row of head) {
      const col = row.findIndex((cell) => normalize(cell).includes(label));
      if (col >= 0) return col;
    }
    return -1;
  };
  const general = columnOf("一般労働者");
  const part = columnOf("パートタイム");
  if (general < 0 || part < 0) return null;
  // 調査産業計の指数は一般労働者の列より前にある最初の数値列
  const all = 2;
  const headerAt = (col: number, text: string) =>
    head.some((row) => normalize(row[col]).includes(text));
  const pick = (index: number) => {
    if (!headerAt(index + 1, "前年比")) return null;
    const real = withReal && headerAt(index + 2, "実質") ? index + 2 : null;
    if (withReal && real == null) return null;
    return { index, yoy: index + 1, real };
  };
  const columns = { all: pick(all), general: pick(general), part: pick(part) };
  if (!columns.all || !columns.general || !columns.part) return null;
  return columns as Columns;
}

/** "2026年1月" "2月" "10月(速報)" "2025年" "令和7年9月" を年月にする */
export function parsePeriodLabel(
  label: string,
  carryYear: number | null
): { period: string; year: number; annual: boolean; preliminary: boolean } | null {
  const text = normalize(label);
  if (!text) return null;
  const preliminary = text.includes("速報");
  const era = /^(令和|平成)(\d+|元)年(?:(\d{1,2})月)?/.exec(text);
  const western = /^(\d{4})年(?:(\d{1,2})月)?/.exec(text);
  const monthOnly = /^(\d{1,2})月/.exec(text);
  let year: number | null = null;
  let month: number | null = null;
  if (era) {
    year = eraToYear(era[1], era[2] === "元" ? 1 : Number(era[2]));
    month = era[3] ? Number(era[3]) : null;
  } else if (western) {
    year = Number(western[1]);
    month = western[2] ? Number(western[2]) : null;
  } else if (monthOnly && carryYear != null) {
    year = carryYear;
    month = Number(monthOnly[1]);
  } else {
    return null;
  }
  if (year == null) return null;
  if (month == null) return { period: String(year), year, annual: true, preliminary };
  if (month < 1 || month > 12) return null;
  return { period: monthPeriod(year, month), year, annual: false, preliminary };
}

/**
 * 時系列表（賃金指数・労働時間指数）を読む。
 * 形式が違う（実質前年比の列がない古い形式など）ときは null を返し、取り込まない。
 */
export function parseIndexTable(rows: Cell[][], kind: "wage" | "hours"): IndexRow[] | null {
  const sections = kind === "wage" ? WAGE_SECTIONS : HOURS_SECTIONS;
  const columns = findColumns(rows, kind === "wage");
  if (!columns) return null;
  const result: IndexRow[] = [];
  let section: string | null = null;
  let year: number | null = null;
  for (const row of rows) {
    const label = normalize(row[0]);
    const matched = sections.find((s) => label === normalize(s.label));
    if (matched) {
      section = matched.key;
      year = null;
      continue;
    }
    if (!section) continue;
    const period = parsePeriodLabel(label, year);
    if (!period) continue;
    year = period.year;
    for (const worker of ["all", "general", "part"] as const) {
      const col = columns[worker];
      const index = toNumber(row[col.index]);
      const yoy = toNumber(row[col.yoy]);
      const realYoy = col.real == null ? null : toNumber(row[col.real]);
      if (index == null && yoy == null && realYoy == null) continue;
      result.push({ period: period.period, section, worker, index, yoy, realYoy, preliminary: period.preliminary });
    }
  }
  const sectionsFound = new Set(result.map((row) => row.section));
  if (sectionsFound.size !== sections.length) return null;
  return result;
}

export type AmountRow = {
  period: string;
  worker: WorkerKey;
  /** 産業名（調査産業計は "調査産業計"） */
  industry: string;
  /** section → 金額（円）または時間 */
  values: Record<string, number | null>;
  /** section → 前年比（%） */
  yoy: Record<string, number | null>;
};

/** "（事業所規模５人以上、2026（令和８）年10月速報）" */
export function parseTitlePeriod(rows: Cell[][]): { period: string; preliminary: boolean } | null {
  for (const row of rows.slice(0, 6)) {
    for (const cell of row) {
      const text = normalize(cell);
      const match = /(\d{4})(?:\([^)]*\))?年(\d{1,2})月(速報|確報)?/.exec(text);
      if (match) {
        return { period: monthPeriod(Number(match[1]), Number(match[2])), preliminary: match[3] === "速報" };
      }
    }
  }
  return null;
}

const WORKER_LABELS: Record<string, WorkerKey> = {
  就業形態計: "all",
  一般労働者: "general",
  パートタイム労働者: "part",
};

/**
 * その月の実数（第1表 月間現金給与額・第2表 月間実労働時間）を読む。
 * 列は「実数・前年比」の組が左から sections の順に並ぶ。
 */
export function parseAmountTable(
  rows: Cell[][],
  layout: readonly { key: string; col: number }[]
): { period: string; preliminary: boolean; rows: AmountRow[] } | null {
  const title = parseTitlePeriod(rows);
  if (!title) return null;
  const result: AmountRow[] = [];
  let worker: WorkerKey | null = null;
  for (const row of rows) {
    for (const col of [0, 1]) {
      const key = WORKER_LABELS[normalize(row[col])];
      if (key) worker = key;
    }
    if (!worker) continue;
    const name = normalize(row[1]) || normalize(row[0]);
    if (!name || WORKER_LABELS[name] || typeof row[2] !== "number") continue;
    const values: Record<string, number | null> = {};
    const yoy: Record<string, number | null> = {};
    for (const { key, col } of layout) {
      values[key] = toNumber(row[col]);
      yoy[key] = toNumber(row[col + 1]);
    }
    result.push({ period: title.period, worker, industry: name, values, yoy });
  }
  if (!result.some((row) => row.industry === "調査産業計" && row.worker === "all")) return null;
  return { period: title.period, preliminary: title.preliminary, rows: result };
}

/** 第1表 月間現金給与額の列 */
export const WAGE_AMOUNT_LAYOUT = [
  { key: "total", col: 2 },
  { key: "regular", col: 4 },
  { key: "scheduled", col: 6 },
  { key: "overtimePay", col: 8 },
  { key: "special", col: 10 },
] as const;

/** 第2表 月間実労働時間及び出勤日数の列 */
export const HOURS_AMOUNT_LAYOUT = [
  { key: "total", col: 2 },
  { key: "scheduled", col: 4 },
  { key: "overtime", col: 6 },
  { key: "days", col: 8 },
] as const;
