/**
 * e-Stat に置かれた長期時系列のファイルを読む（純粋関数）。
 * - 毎月勤労統計調査「長期時系列表」（賃金指数の Excel）
 * - 毎月勤労統計調査「実数・指数累積データ 実数」（給与額の CSV）
 * - 消費者物価指数 2025年基準「長期時系列データ」（中分類指数の CSV）
 */
import { monthPeriod } from "../stats/period";
import { type Cell, normalize } from "./parse";

export const ESTAT_BASE = "https://www.e-stat.go.jp";

export type EstatFile = {
  statInfId: string;
  fileKind: string;
  /** 一覧に出ている名前（表番号を除く） */
  title: string;
  /** 一覧の「公開（更新）日」 "2026-11-25" */
  updatedOn: string | null;
  /** 一覧の「調査年月」 "2026年9月" "2025年" */
  surveyPeriod: string | null;
};

/** e-Stat の「ファイル」一覧（layout=datalist）から、ファイルの ID・名前・更新日を読む */
export function parseEstatListing(html: string): EstatFile[] {
  const files: EstatFile[] = [];
  for (const item of html.split("stat-dataset_list-item").slice(1)) {
    const id = /statInfId=(\d+)&(?:amp;)?fileKind=(\d+)/.exec(item);
    if (!id) continue;
    const text = item
      .replace(/<[^>]+>/g, " ")
      .replace(/&nbsp;/g, " ")
      .replace(/\s+/g, " ")
      .trim();
    const title = /表番号\s*[\d-]+\s+(.+?)\s+調査年月/.exec(text)?.[1] ?? /^(?:">\s*)?(.+?)\s+調査年月/.exec(text)?.[1] ?? "";
    files.push({
      statInfId: id[1],
      fileKind: id[2],
      title: title.replace(/^">\s*/, "").trim(),
      updatedOn: /公開（更新）日\s*(\d{4}-\d{2}-\d{2})/.exec(text)?.[1] ?? null,
      surveyPeriod: /調査年月\s*(\d{4}年(?:\d{1,2}月)?)/.exec(text)?.[1] ?? null,
    });
  }
  return files;
}

export function estatDownloadUrl(file: Pick<EstatFile, "statInfId" | "fileKind">): string {
  return `${ESTAT_BASE}/stat-search/file-download?statInfId=${file.statInfId}&fileKind=${file.fileKind}`;
}

/** 名前が完全に一致するファイルを1つ選ぶ（全角・半角の違いは無視） */
export function pickFile(files: readonly EstatFile[], title: string): EstatFile | null {
  const wanted = normalize(title);
  return files.find((file) => normalize(file.title) === wanted) ?? null;
}

const toNumber = (value: Cell): number | null => {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  const text = normalize(value).replace(/,/g, "");
  if (text === "" || !/^-?\d+(\.\d+)?$/.test(text)) return null;
  return Number(text);
};

export type LongWageTable = {
  /** 表の見出し（産業・規模・就業形態の確認に使う） */
  heading: string;
  /** "2026-09" または "2025"（年平均） → 値。欠測は入れない */
  index: Map<string, number>;
  yoy: Map<string, number>;
};

/**
 * 長期時系列表（hon-t07.xls など）の「TL」（調査産業計）シートを読む。
 * 上が指数、下が前年比の2段。列は 年・年平均・半期・四半期・1〜12月・年度平均。
 */
export function parseLongWageSheet(rows: Cell[][]): LongWageTable | null {
  const index = new Map<string, number>();
  const yoy = new Map<string, number>();
  let block: "index" | "yoy" | null = null;
  let months: number[] | null = null;
  let annual: number | null = null;
  const heading: string[] = [];
  for (const row of rows) {
    const first = normalize(row[0]);
    if (heading.length < 4 && row.some((cell) => normalize(cell) !== "")) {
      heading.push(row.map((cell) => normalize(cell)).filter(Boolean).join(" "));
    }
    if (first.startsWith("指数(Indices)")) {
      block = "index";
      months = null;
      continue;
    }
    if (first.startsWith("前年比(Year-on-year")) {
      block = "yoy";
      months = null;
      continue;
    }
    if (first === "年" && block) {
      // 1〜12 の月の列と、1-12（年平均）の列の位置
      months = Array.from({ length: 12 }, (_, i) => row.findIndex((cell) => cell === i + 1));
      annual = row.findIndex((cell) => normalize(cell) === "1-12");
      if (months.some((col) => col < 0) || annual < 0) return null;
      continue;
    }
    if (!block || !months || annual == null) continue;
    const year = typeof row[0] === "number" ? row[0] : Number(first);
    if (!Number.isInteger(year) || year < 1900 || year > 2200) continue;
    const target = block === "index" ? index : yoy;
    const yearValue = toNumber(row[annual]);
    if (yearValue != null) target.set(String(year), yearValue);
    months.forEach((col, i) => {
      const value = toNumber(row[col]);
      if (value != null) target.set(monthPeriod(year, i + 1), value);
    });
  }
  if (index.size === 0 || yoy.size === 0) return null;
  return { heading: heading.join(" / "), index, yoy };
}

export type AmountKey = "total" | "regular" | "scheduled";
export type LongAmountRow = {
  /** "2026-09" または "2025"（年平均） */
  period: string;
  worker: "all" | "general" | "part";
  values: Record<AmountKey, number | null>;
};

const WORKER_CODES: Record<string, LongAmountRow["worker"]> = { "0": "all", "1": "general", "2": "part" };

/**
 * 実数・指数累積データ「実数」の CSV から、調査産業計（TL）・事業所規模5人以上（T）の給与額を読む。
 * 列: 種別,年,月,産業分類,規模,就業形態,現金給与総額,きまって支給する給与,所定内給与,…
 */
export function parseLongAmountCsv(text: string): LongAmountRow[] | null {
  const lines = text.split(/\r?\n/);
  const header = lines[0]?.split(",").map((cell) => normalize(cell)) ?? [];
  const col = (name: string) => header.indexOf(name);
  const cols = {
    year: col("年"), month: col("月"), industry: col("産業分類"), size: col("規模"), worker: col("就業形態"),
    total: col("現金給与総額"), regular: col("きまって支給する給与"), scheduled: col("所定内給与"),
  };
  if (Object.values(cols).some((index) => index < 0)) return null;
  const rows: LongAmountRow[] = [];
  for (const line of lines.slice(1)) {
    if (!line.includes(",TL")) continue;
    const cells = line.split(",");
    if (cells[cols.industry]?.trim() !== "TL" || cells[cols.size]?.trim() !== "T") continue;
    const worker = WORKER_CODES[cells[cols.worker]?.trim() ?? ""];
    const year = Number(cells[cols.year]);
    const month = cells[cols.month]?.trim();
    if (!worker || !Number.isInteger(year)) continue;
    let period: string;
    if (month === "CY") period = String(year);
    else if (/^\d{1,2}$/.test(month ?? "") && Number(month) >= 1 && Number(month) <= 12) period = monthPeriod(year, Number(month));
    else continue;
    rows.push({
      period,
      worker,
      values: {
        total: toNumber(cells[cols.total]),
        regular: toNumber(cells[cols.regular]),
        scheduled: toNumber(cells[cols.scheduled]),
      },
    });
  }
  return rows.length > 0 ? rows : null;
}

/**
 * 消費者物価指数の長期時系列 CSV（中分類指数など）から、指定した類・品目符号の列を読む。
 * 行の頭が "197001"（月）または "1970"（年）。空欄は欠測として入れない。
 */
export function parseCpiLongCsv(text: string, codes: readonly string[]): Map<string, Map<string, number>> | null {
  const lines = text.split(/\r?\n/);
  const codeLine = lines.find((line) => normalize(line.split(",")[0]).startsWith("類・品目符号"));
  if (!codeLine) return null;
  const codeCells = codeLine.split(",").map((cell) => normalize(cell));
  const result = new Map<string, Map<string, number>>();
  const columns = codes.map((code) => [code, codeCells.indexOf(code)] as const);
  if (columns.some(([, index]) => index < 1)) return null;
  for (const [code] of columns) result.set(code, new Map());
  for (const line of lines) {
    const cells = line.split(",");
    const head = normalize(cells[0]);
    let period: string | null = null;
    if (/^\d{6}$/.test(head)) {
      const month = Number(head.slice(4));
      if (month >= 1 && month <= 12) period = monthPeriod(Number(head.slice(0, 4)), month);
    } else if (/^\d{4}$/.test(head)) {
      period = head;
    }
    if (!period) continue;
    for (const [code, index] of columns) {
      const value = toNumber(cells[index]);
      if (value != null) result.get(code)?.set(period, value);
    }
  }
  return result;
}

/** Shift_JIS と UTF-8 のどちらでも読めるように文字にする */
export function decodeText(buffer: ArrayBuffer | Uint8Array): string {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  const utf8 = new TextDecoder("utf-8").decode(bytes);
  if (!utf8.includes("�")) return utf8;
  return new TextDecoder("shift_jis").decode(bytes);
}
