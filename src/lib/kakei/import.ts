import "server-only";
import { createHash } from "node:crypto";
import { extractText, getDocumentProxy } from "unpdf";
import * as XLSX from "xlsx";
import { createPool } from "@/lib/db";
import { type Cell, type KakeiSummaryRow, parseSummaryPdf, parseTable1, parseTable2 } from "./parse";
import { KAKEI_PDF_URL, KAKEI_TABLE1_URL, KAKEI_TABLE2_URL } from "./source";

const HEADERS = { "user-agent": "Mozilla/5.0 (compatible; cpi-site)" };

export const KAKEI_SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS kakei_monthly (
  ym INTEGER NOT NULL,
  code TEXT NOT NULL,
  amount REAL,
  nominal_yoy REAL,
  real_yoy REAL,
  contrib REAL,
  PRIMARY KEY (ym, code)
);
CREATE TABLE IF NOT EXISTS kakei_items (
  ym INTEGER NOT NULL,
  seq INTEGER NOT NULL,
  name TEXT NOT NULL,
  level INTEGER NOT NULL,
  unit TEXT,
  rate_kind TEXT NOT NULL,
  all_amount REAL,
  all_rate REAL,
  all_contrib REAL,
  workers_amount REAL,
  workers_rate REAL,
  workers_contrib REAL,
  noocc_amount REAL,
  noocc_rate REAL,
  noocc_contrib REAL,
  PRIMARY KEY (ym, seq)
);
CREATE TABLE IF NOT EXISTS kakei_summary (
  ym INTEGER PRIMARY KEY,
  real_ma3 REAL,
  sa_index REAL,
  sa_mom REAL
);
CREATE TABLE IF NOT EXISTS cpi_imports (
  area TEXT PRIMARY KEY,
  source_hash TEXT NOT NULL,
  latest_ym INTEGER NOT NULL,
  row_count INTEGER NOT NULL,
  imported_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
`;

/** 取り込みの記録（cpi_imports）に使う名前 */
export const KAKEI_IMPORT_KEY = "kakei";

async function download(url: string): Promise<ArrayBuffer> {
  const response = await fetch(url, { cache: "no-store", headers: HEADERS });
  if (!response.ok) {
    throw new Error(`${url} の取得に失敗しました (${response.status})`);
  }
  return response.arrayBuffer();
}

/** raw=false のときは、表に見えている文字（「*」の印つき）で読む */
function sheetRows(buffer: ArrayBuffer, raw: boolean) {
  const book = XLSX.read(new Uint8Array(buffer));
  return XLSX.utils.sheet_to_json(book.Sheets[book.SheetNames[0]], {
    header: 1,
    raw,
    defval: "",
  }) as Cell[][];
}

/** 家計調査報告（PDF）の1ページ目を読む。読めなくても Excel の取り込みは止めない */
async function readSummary(buffer: ArrayBuffer | null): Promise<KakeiSummaryRow[]> {
  if (!buffer) return [];
  try {
    const pdf = await getDocumentProxy(new Uint8Array(buffer));
    const { text } = await extractText(pdf, { mergePages: false });
    return parseSummaryPdf(String(text[0] ?? ""));
  } catch (error) {
    console.warn("家計調査報告（PDF）を読めませんでした", error);
    return [];
  }
}

export type KakeiImportResult = {
  status: "imported" | "unchanged";
  latestYm: number;
  /** PDF から読んだ月の数（季節調整済実質指数など） */
  summaryMonths: number;
};

/**
 * 統計局の第1表・第2表（Excel）と家計調査報告（PDF）を取り込む（前回と同じファイルなら何もしない）。
 * 第1表は直近25か月しか載っていないので、古い月は消さずに残し、届いた月だけ上書きする。
 */
export async function importKakei({ force = false } = {}): Promise<KakeiImportResult> {
  const [table1, table2, summaryPdf] = await Promise.all([
    download(KAKEI_TABLE1_URL),
    download(KAKEI_TABLE2_URL),
    download(KAKEI_PDF_URL).catch((error) => {
      console.warn("家計調査報告（PDF）を取得できませんでした", error);
      return null;
    }),
  ]);
  const hash = createHash("sha256");
  hash.update(new Uint8Array(table1));
  hash.update(new Uint8Array(table2));
  if (summaryPdf) hash.update(new Uint8Array(summaryPdf));
  const sourceHash = hash.digest("hex");

  const pool = createPool();
  const client = await pool.connect();
  try {
    await client.query(KAKEI_SCHEMA_SQL);
    const previous = await client.query(
      "SELECT source_hash, latest_ym FROM cpi_imports WHERE area = $1",
      [KAKEI_IMPORT_KEY]
    );
    const latestKnown: number = previous.rows[0]?.latest_ym ?? 0;
    if (!force && previous.rows[0]?.source_hash === sourceHash) {
      return { status: "unchanged", latestYm: latestKnown, summaryMonths: 0 };
    }

    const monthly = parseTable1(sheetRows(table1, true));
    const { ym: itemsYm, items } = parseTable2(sheetRows(table2, false));
    const summary = await readSummary(summaryPdf);
    const latestYm = Math.max(
      ...monthly.filter((row) => row.code === "consumption" && row.amount != null).map((row) => row.ym)
    );

    await client.query("BEGIN");
    await client.query(
      `INSERT INTO kakei_monthly (ym, code, amount, nominal_yoy, real_yoy, contrib)
       SELECT * FROM unnest($1::int[], $2::text[], $3::real[], $4::real[], $5::real[], $6::real[])
       ON CONFLICT (ym, code) DO UPDATE SET amount = EXCLUDED.amount,
         nominal_yoy = EXCLUDED.nominal_yoy, real_yoy = EXCLUDED.real_yoy,
         contrib = COALESCE(EXCLUDED.contrib, kakei_monthly.contrib)`,
      [
        monthly.map((row) => row.ym),
        monthly.map((row) => row.code),
        monthly.map((row) => row.amount),
        monthly.map((row) => row.nominalYoy),
        monthly.map((row) => row.realYoy),
        monthly.map((row) => row.contrib),
      ]
    );
    await client.query("DELETE FROM kakei_items WHERE ym = $1", [itemsYm]);
    const value = (pick: (item: (typeof items)[number]) => number | null) => items.map(pick);
    await client.query(
      `INSERT INTO kakei_items (ym, seq, name, level, unit, rate_kind,
         all_amount, all_rate, all_contrib, workers_amount, workers_rate, workers_contrib,
         noocc_amount, noocc_rate, noocc_contrib)
       SELECT $1, * FROM unnest($2::int[], $3::text[], $4::int[], $5::text[], $6::text[],
         $7::real[], $8::real[], $9::real[], $10::real[], $11::real[], $12::real[],
         $13::real[], $14::real[], $15::real[])`,
      [
        itemsYm,
        items.map((item) => item.seq),
        items.map((item) => item.name),
        items.map((item) => item.level),
        items.map((item) => item.unit),
        items.map((item) => item.rateKind),
        value((item) => item.values.all.amount),
        value((item) => item.values.all.rate),
        value((item) => item.values.all.contrib),
        value((item) => item.values.workers.amount),
        value((item) => item.values.workers.rate),
        value((item) => item.values.workers.contrib),
        value((item) => item.values.noOccupation.amount),
        value((item) => item.values.noOccupation.rate),
        value((item) => item.values.noOccupation.contrib),
      ]
    );
    if (summary.length > 0) {
      // 季節調整値は毎年1月分の公表時に過去にさかのぼって改定されるので、届いた月は上書きする
      await client.query(
        `INSERT INTO kakei_summary (ym, real_ma3, sa_index, sa_mom)
         SELECT * FROM unnest($1::int[], $2::real[], $3::real[], $4::real[])
         ON CONFLICT (ym) DO UPDATE SET real_ma3 = EXCLUDED.real_ma3,
           sa_index = EXCLUDED.sa_index, sa_mom = EXCLUDED.sa_mom`,
        [
          summary.map((row) => row.ym),
          summary.map((row) => row.realMa3),
          summary.map((row) => row.saIndex),
          summary.map((row) => row.saMom),
        ]
      );
    }
    await client.query(
      `INSERT INTO cpi_imports (area, source_hash, latest_ym, row_count, imported_at)
       VALUES ($1, $2, $3, $4, NOW())
       ON CONFLICT (area) DO UPDATE SET source_hash = EXCLUDED.source_hash,
         latest_ym = EXCLUDED.latest_ym, row_count = EXCLUDED.row_count,
         imported_at = NOW()`,
      [KAKEI_IMPORT_KEY, sourceHash, Math.max(latestYm, latestKnown), monthly.length + items.length]
    );
    await client.query("COMMIT");
    return { status: "imported", latestYm, summaryMonths: summary.length };
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw error;
  } finally {
    client.release();
    await pool.end();
  }
}
