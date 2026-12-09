import "server-only";
import { createHash } from "node:crypto";
import * as XLSX from "xlsx";
import { createPool } from "@/lib/db";
import type { StatValue } from "../chingin/values";
import { logImport, STATS_SCHEMA_SQL, upsertValues } from "../stats/store";
import { type Cell, parseMinWageHistory } from "./parse";
import { findHistoryXlsx, MINWAGE_PAGE_URL } from "./source";

const HEADERS = { "user-agent": "Mozilla/5.0 (compatible; cpi-site)" };
export const MINWAGE_IMPORT_KEY = "minwage";

export type MinWageImportResult = { status: "imported" | "unchanged"; latestFiscalYear: number; values: number };

/** 地域別最低賃金の改定状況（平成14年度〜）を取り込む。前回と同じファイルなら何もしない */
export async function importMinWage({ force = false } = {}): Promise<MinWageImportResult> {
  const page = await fetch(MINWAGE_PAGE_URL, { cache: "no-store", headers: HEADERS });
  if (!page.ok) throw new Error(`${MINWAGE_PAGE_URL} の取得に失敗しました (${page.status})`);
  const url = findHistoryXlsx(await page.text());
  if (!url) throw new Error("地域別最低賃金の改定状況（Excel）が見つかりませんでした");
  const response = await fetch(url, { cache: "no-store", headers: HEADERS });
  if (!response.ok) throw new Error(`${url} の取得に失敗しました (${response.status})`);
  const buffer = await response.arrayBuffer();
  const sourceHash = createHash("sha256").update(new Uint8Array(buffer)).digest("hex");
  const book = XLSX.read(new Uint8Array(buffer));
  const history = parseMinWageHistory(
    XLSX.utils.sheet_to_json(book.Sheets[book.SheetNames[0]], { header: 1, raw: true, defval: "" }) as Cell[][]
  );
  if (!history) throw new Error("地域別最低賃金の改定状況の形式が想定と違います");
  const latestFiscalYear = Math.max(...history.rows.map((row) => row.fiscalYear));

  const values: StatValue[] = [];
  for (const row of history.rows) {
    const period = `FY${row.fiscalYear}`;
    values.push({ indicator: "minwage.amount", period, dimension: row.prefecture, value: row.amount, status: "final", sourceUrl: url });
    if (row.effective) {
      values.push({
        indicator: "minwage.effective", period, dimension: row.prefecture,
        value: Number(row.effective.replace(/-/g, "")), status: "final", sourceUrl: url,
      });
    }
  }
  for (const [fiscalYear, amount] of history.national) {
    values.push({ indicator: "minwage.national_weighted", period: `FY${fiscalYear}`, value: amount, status: "final", sourceUrl: url });
  }

  const pool = createPool();
  const client = await pool.connect();
  try {
    await client.query(STATS_SCHEMA_SQL);
    const previous = await client.query("SELECT source_hash FROM cpi_imports WHERE area = $1", [MINWAGE_IMPORT_KEY]);
    if (!force && previous.rows[0]?.source_hash === sourceHash) {
      return { status: "unchanged", latestFiscalYear, values: 0 };
    }
    await client.query("BEGIN");
    const count = await upsertValues(client, values);
    await client.query(
      `INSERT INTO cpi_imports (area, source_hash, latest_ym, row_count, imported_at)
       VALUES ($1, $2, $3, $4, NOW())
       ON CONFLICT (area) DO UPDATE SET source_hash = EXCLUDED.source_hash,
         latest_ym = EXCLUDED.latest_ym, row_count = EXCLUDED.row_count, imported_at = NOW()`,
      [MINWAGE_IMPORT_KEY, sourceHash, latestFiscalYear, count]
    );
    await logImport(client, MINWAGE_IMPORT_KEY, "imported", `FY${latestFiscalYear}`, count);
    await client.query("COMMIT");
    return { status: "imported", latestFiscalYear, values: count };
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    await logImport(client, MINWAGE_IMPORT_KEY, "failed", String(error), null).catch(() => {});
    throw error;
  } finally {
    client.release();
    await pool.end();
  }
}
