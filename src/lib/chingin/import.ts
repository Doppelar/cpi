import "server-only";
import { createHash } from "node:crypto";
import * as XLSX from "xlsx";
import { createPool } from "@/lib/db";
import { STATS_SCHEMA_SQL, logImport, upsertValues } from "../stats/store";
import { type StatValue, valuesFromTables } from "./values";
import type { Cell } from "./parse";
import {
  findReleases,
  MAIKIN_LIST_URL,
  type MaikinRelease,
  releaseFileUrl,
  yearEarlier,
} from "./source";

const HEADERS = { "user-agent": "Mozilla/5.0 (compatible; cpi-site)" };
export const CHINGIN_IMPORT_KEY = "maikin";

async function download(url: string): Promise<ArrayBuffer> {
  const response = await fetch(url, { cache: "no-store", headers: HEADERS });
  if (!response.ok) throw new Error(`${url} の取得に失敗しました (${response.status})`);
  return response.arrayBuffer();
}

function sheetRows(buffer: ArrayBuffer): Cell[][] {
  const book = XLSX.read(new Uint8Array(buffer));
  return XLSX.utils.sheet_to_json(book.Sheets[book.SheetNames[0]], { header: 1, raw: true, defval: "" }) as Cell[][];
}

type Downloaded = { release: MaikinRelease; files: Record<"t01" | "t02" | "c01" | "c02", ArrayBuffer> };

async function downloadRelease(release: MaikinRelease): Promise<Downloaded> {
  const names = ["t01", "t02", "c01", "c02"] as const;
  const buffers = await Promise.all(names.map((name) => download(releaseFileUrl(release, name))));
  return { release, files: Object.fromEntries(names.map((name, i) => [name, buffers[i]])) as Downloaded["files"] };
}

/** 1回の公表分を値の一覧にする。形式が違えば例外 */
function releaseValues({ release, files }: Downloaded): StatValue[] {
  return valuesFromTables(release, {
    t01: sheetRows(files.t01),
    t02: sheetRows(files.t02),
    c01: sheetRows(files.c01),
    c02: sheetRows(files.c02),
  });
}

export type ChinginImportResult = {
  status: "imported" | "unchanged";
  release: string;
  values: number;
  backfilled: string | null;
};

/**
 * 毎月勤労統計調査の最新の公表（速報または確報）を取り込む。
 * 初回（まだ値がない）ときは、1年前の公表も先に読んで期間を延ばす。
 */
export async function importChingin({ force = false } = {}): Promise<ChinginImportResult> {
  const page = await fetch(MAIKIN_LIST_URL, { cache: "no-store", headers: HEADERS });
  if (!page.ok) throw new Error(`${MAIKIN_LIST_URL} の取得に失敗しました (${page.status})`);
  const [latest] = findReleases(await page.text());
  if (!latest) throw new Error("毎月勤労統計調査の公表が見つかりませんでした");
  const current = await downloadRelease(latest);
  const hash = createHash("sha256");
  for (const buffer of Object.values(current.files)) hash.update(new Uint8Array(buffer));
  const sourceHash = hash.digest("hex");
  const label = `${latest.yymm}${latest.kind}`;

  const pool = createPool();
  const client = await pool.connect();
  try {
    await client.query(STATS_SCHEMA_SQL);
    const previous = await client.query("SELECT source_hash FROM cpi_imports WHERE area = $1", [CHINGIN_IMPORT_KEY]);
    if (!force && previous.rows[0]?.source_hash === sourceHash) {
      return { status: "unchanged", release: label, values: 0, backfilled: null };
    }
    const existing = await client.query("SELECT 1 FROM stat_values WHERE indicator LIKE 'wage.%' LIMIT 1");
    let backfilled: string | null = null;
    const batches: StatValue[][] = [];
    if (existing.rowCount === 0) {
      const older = yearEarlier(latest);
      try {
        batches.push(releaseValues(await downloadRelease(older)));
        backfilled = older.yymm;
      } catch (error) {
        console.warn("1年前の毎月勤労統計を読めませんでした", error);
      }
    }
    batches.push(releaseValues(current));

    await client.query("BEGIN");
    let count = 0;
    // 古い公表から順に書き、新しい公表の値（確報・改定値）で上書きする
    for (const batch of batches) count += await upsertValues(client, batch);
    const latestYm = Number(`20${latest.yymm}`);
    await client.query(
      `INSERT INTO cpi_imports (area, source_hash, latest_ym, row_count, imported_at)
       VALUES ($1, $2, $3, $4, NOW())
       ON CONFLICT (area) DO UPDATE SET source_hash = EXCLUDED.source_hash,
         latest_ym = EXCLUDED.latest_ym, row_count = EXCLUDED.row_count, imported_at = NOW()`,
      [CHINGIN_IMPORT_KEY, sourceHash, latestYm, count]
    );
    await logImport(client, CHINGIN_IMPORT_KEY, "imported", label, count);
    await client.query("COMMIT");
    return { status: "imported", release: label, values: count, backfilled };
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    await logImport(client, CHINGIN_IMPORT_KEY, "failed", String(error), null).catch(() => {});
    throw error;
  } finally {
    client.release();
    await pool.end();
  }
}
