import "server-only";
import { createHash } from "node:crypto";
import * as XLSX from "xlsx";
import { createPool } from "@/lib/db";
import type { StatValue } from "../chingin/values";
import { logImport, STATS_SCHEMA_SQL, upsertValues } from "../stats/store";
import {
  type Cell,
  findEstatFile,
  type Observation,
  parseJobRatio,
  parseLfsMain,
  parseLfsRegular,
  parsePrefectureRatio,
} from "./parse";

const HEADERS = { "user-agent": "Mozilla/5.0 (compatible; cpi-site)" };
const ESTAT = "https://www.e-stat.go.jp";
/** 労働力調査 長期時系列データ（基本集計・月別結果）のファイル一覧 */
export const LFS_LIST_URL = `${ESTAT}/stat-search/files?tclass=000001226526&cycle=0`;
/** 一般職業紹介状況（月次）のファイル一覧 */
export const JOBS_LIST_URL = `${ESTAT}/stat-search/files?page=1&toukei=00450222&tstat=000001020327&cycle=1&tclass1=000001251121&layout=datalist&tclass2val=0`;
export const KOYOU_IMPORT_KEY = "koyou";

async function fetchOk(url: string) {
  const response = await fetch(url, { cache: "no-store", headers: HEADERS });
  if (!response.ok) throw new Error(`${url} の取得に失敗しました (${response.status})`);
  return response;
}

function fileUrl(id: string) {
  return `${ESTAT}/stat-search/file-download?statInfId=${id}&fileKind=0`;
}

async function downloadTable(listHtml: string, tableNo: string) {
  const id = findEstatFile(listHtml, tableNo);
  if (!id) throw new Error(`e-Stat の一覧に表番号 ${tableNo} が見つかりませんでした`);
  const url = fileUrl(id);
  const buffer = await (await fetchOk(url)).arrayBuffer();
  return { url, buffer, book: XLSX.read(new Uint8Array(buffer)) };
}

function sheet(book: XLSX.WorkBook, index: number): Cell[][] {
  return XLSX.utils.sheet_to_json(book.Sheets[book.SheetNames[index]], { header: 1, raw: true, defval: "" }) as Cell[][];
}

function toValues(observations: Observation[] | null, name: string, map: (o: Observation) => { indicator: string; dimension: string }, url: string): StatValue[] {
  if (!observations) throw new Error(`${name} の形式が想定と違います`);
  return observations.map((o) => ({ ...map(o), period: o.period, value: o.value, status: "final" as const, sourceUrl: url }));
}

/** "unemploymentRate|male" → labor.unemploymentRate / male */
const lfsMap = (o: Observation) => {
  const [key, dimension = ""] = o.dimension.split("|");
  return { indicator: `labor.${key}`, dimension };
};

export type KoyouImportResult = { status: "imported" | "unchanged"; latest: string | null; values: number };

/** 労働力調査と一般職業紹介状況を取り込む（同じファイルなら何もしない） */
export async function importKoyou({ force = false } = {}): Promise<KoyouImportResult> {
  const [lfsList, jobsList] = await Promise.all([
    fetchOk(LFS_LIST_URL).then((r) => r.text()),
    fetchOk(JOBS_LIST_URL).then((r) => r.text()),
  ]);
  const [main, regular, newJobs, jobs, prefectures] = await Promise.all([
    downloadTable(lfsList, "1-a-1"),
    downloadTable(lfsList, "1-a-4"),
    downloadTable(jobsList, "2"),
    downloadTable(jobsList, "3"),
    downloadTable(jobsList, "11"),
  ]);
  const hash = createHash("sha256");
  for (const file of [main, regular, newJobs, jobs, prefectures]) hash.update(new Uint8Array(file.buffer));
  const sourceHash = hash.digest("hex");

  const values: StatValue[] = [
    ...toValues(parseLfsMain(sheet(main.book, 0)), "労働力調査 a-1", lfsMap, main.url),
    ...toValues(parseLfsRegular(sheet(regular.book, 0)), "労働力調査 a-4", lfsMap, regular.url),
    ...toValues(parseJobRatio(sheet(newJobs.book, 0)), "新規求人倍率（第2表）", () => ({ indicator: "labor.newJobsRatio", dimension: "" }), newJobs.url),
    ...toValues(parseJobRatio(sheet(jobs.book, 0)), "有効求人倍率（第3表）", () => ({ indicator: "labor.jobsRatio", dimension: "" }), jobs.url),
    ...toValues(
      parsePrefectureRatio(sheet(prefectures.book, prefectures.book.SheetNames.findIndex((n) => n.includes("有効求人倍率") && n.includes("季節調整値")))),
      "都道府県別有効求人倍率（第11表）",
      (o) => ({ indicator: "labor.jobsRatio", dimension: o.dimension }),
      prefectures.url
    ).filter((v) => v.dimension !== ""),
  ];
  const latest = values.filter((v) => v.indicator === "labor.unemploymentRate" && v.dimension === "").map((v) => v.period).sort().at(-1) ?? null;

  const pool = createPool();
  const client = await pool.connect();
  try {
    await client.query(STATS_SCHEMA_SQL);
    const previous = await client.query("SELECT source_hash FROM cpi_imports WHERE area = $1", [KOYOU_IMPORT_KEY]);
    if (!force && previous.rows[0]?.source_hash === sourceHash) {
      return { status: "unchanged", latest, values: 0 };
    }
    await client.query("BEGIN");
    const count = await upsertValues(client, values);
    await client.query(
      `INSERT INTO cpi_imports (area, source_hash, latest_ym, row_count, imported_at)
       VALUES ($1, $2, $3, $4, NOW())
       ON CONFLICT (area) DO UPDATE SET source_hash = EXCLUDED.source_hash,
         latest_ym = EXCLUDED.latest_ym, row_count = EXCLUDED.row_count, imported_at = NOW()`,
      [KOYOU_IMPORT_KEY, sourceHash, Number((latest ?? "0-0").replace("-", "")), count]
    );
    await logImport(client, KOYOU_IMPORT_KEY, "imported", latest, count);
    await client.query("COMMIT");
    return { status: "imported", latest, values: count };
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    await logImport(client, KOYOU_IMPORT_KEY, "failed", String(error), null).catch(() => {});
    throw error;
  } finally {
    client.release();
    await pool.end();
  }
}
