import "server-only";
import { createHash } from "node:crypto";
import * as XLSX from "xlsx";
import { createPool } from "@/lib/db";
import { CPI_LONG_URL } from "../stats/catalog";
import { STATS_SCHEMA_SQL, logImport, type StatValue, upsertValues } from "../stats/store";
import {
  decodeText,
  type EstatFile,
  estatDownloadUrl,
  parseCpiLongCsv,
  parseEstatListing,
  parseLongAmountCsv,
  parseLongWageSheet,
  pickFile,
} from "./long-parse";
import {
  amountValues,
  CPI_CODES,
  checkHeading,
  cpiValues,
  WAGE_TABLE_TITLES,
  type WageTableKey,
  wageTableValues,
} from "./long-values";
import type { Cell } from "./parse";

export const LONG_IMPORT_KEY = "maikin-long";

const HEADERS = { "user-agent": "Mozilla/5.0 (compatible; cpi-site)" };

/** e-Stat のファイル一覧（毎月同じ URL。ファイルの ID は公表ごとに変わることがある） */
export const LISTINGS = {
  wageLong:
    "https://www.e-stat.go.jp/stat-search/files?page=1&toukei=00450071&tstat=000001011791&cycle=0&tclass1=000001035519&tclass2=000001144287&layout=datalist&tclass3val=0",
  wageAmounts:
    "https://www.e-stat.go.jp/stat-search/files?page=1&toukei=00450071&tstat=000001011791&cycle=0&tclass1=000001035519&tclass2=000001144508&layout=datalist&tclass3val=0",
  cpiMonthly: CPI_LONG_URL,
  cpiAnnual:
    "https://www.e-stat.go.jp/stat-search/files?page=1&layout=datalist&toukei=00200573&tstat=000001243876&tclass1=000001243880&tclass2val=0&cycle=0&tclass2=000001243881&tclass3=000001243883&tclass4=000001243890&tclass5val=0",
} as const;

const AMOUNT_TITLE = "実数・指数累積データ 実数";
const CPI_TITLES = {
  monthlyIndex: "中分類指数（1970年1月～最新月）",
  monthlyYoy: "中分類指数 前年同月比（1971年1月～最新月）",
  annualIndex: "中分類指数（1970年～最新年）",
  annualYoy: "中分類指数 前年比（1971年～最新年）",
} as const;

export const SOURCES_SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS stat_sources (
  source TEXT NOT NULL,
  file_key TEXT NOT NULL,
  title TEXT NOT NULL,
  url TEXT NOT NULL,
  listing_url TEXT NOT NULL,
  survey_period TEXT,
  updated_on DATE,
  fetched_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (source, file_key)
);
`;

async function fetchText(url: string): Promise<string> {
  const response = await fetch(url, { cache: "no-store", headers: HEADERS });
  if (!response.ok) throw new Error(`${url} の取得に失敗しました (${response.status})`);
  return response.text();
}

async function fetchBuffer(url: string): Promise<ArrayBuffer> {
  const response = await fetch(url, { cache: "no-store", headers: HEADERS });
  if (!response.ok) throw new Error(`${url} の取得に失敗しました (${response.status})`);
  return response.arrayBuffer();
}

type Chosen = { key: string; file: EstatFile; listingUrl: string };

function choose(files: EstatFile[], title: string, key: string, listingUrl: string): Chosen {
  const file = pickFile(files, title);
  if (!file) throw new Error(`e-Stat の一覧に「${title}」が見つかりませんでした（名前が変わった可能性があります）`);
  return { key, file, listingUrl };
}

export type LongImportResult = {
  status: "imported" | "unchanged";
  files: number;
  values: number;
};

/**
 * 毎月勤労統計の長期時系列（賃金指数・給与額）と、消費者物価指数の長期時系列を取り込む。
 * 一覧の「公開（更新）日」とファイル ID が前回と同じなら、何もしない。
 */
export async function importLongSeries({ force = false } = {}): Promise<LongImportResult> {
  const [wageList, amountList, cpiMonthlyList, cpiAnnualList] = await Promise.all(
    [LISTINGS.wageLong, LISTINGS.wageAmounts, LISTINGS.cpiMonthly, LISTINGS.cpiAnnual].map(async (url) =>
      parseEstatListing(await fetchText(url))
    )
  );
  const chosen: Chosen[] = [
    ...(Object.entries(WAGE_TABLE_TITLES) as [WageTableKey, string][]).map(([key, title]) =>
      choose(wageList, title, `wage.${key}`, LISTINGS.wageLong)
    ),
    choose(amountList, AMOUNT_TITLE, "amounts", LISTINGS.wageAmounts),
    choose(cpiMonthlyList, CPI_TITLES.monthlyIndex, "cpi.monthly.index", LISTINGS.cpiMonthly),
    choose(cpiMonthlyList, CPI_TITLES.monthlyYoy, "cpi.monthly.yoy", LISTINGS.cpiMonthly),
    choose(cpiAnnualList, CPI_TITLES.annualIndex, "cpi.annual.index", LISTINGS.cpiAnnual),
    choose(cpiAnnualList, CPI_TITLES.annualYoy, "cpi.annual.yoy", LISTINGS.cpiAnnual),
  ];
  const fingerprint = createHash("sha256")
    .update(chosen.map((c) => `${c.key}:${c.file.statInfId}:${c.file.updatedOn}:${c.file.surveyPeriod}`).join("|"))
    .digest("hex");

  const pool = createPool();
  const client = await pool.connect();
  try {
    await client.query(STATS_SCHEMA_SQL);
    await client.query(SOURCES_SCHEMA_SQL);
    const previous = await client.query("SELECT source_hash FROM cpi_imports WHERE area = $1", [LONG_IMPORT_KEY]);
    if (!force && previous.rows[0]?.source_hash === fingerprint) {
      await logImport(client, LONG_IMPORT_KEY, "unchanged", null, 0);
      return { status: "unchanged", files: chosen.length, values: 0 };
    }

    const values: StatValue[] = [];
    // 賃金指数（長期時系列表）は1つずつ読む（1ファイル1MB弱）
    for (const item of chosen.filter((c) => c.key.startsWith("wage."))) {
      const key = item.key.slice("wage.".length) as WageTableKey;
      const url = estatDownloadUrl(item.file);
      const book = XLSX.read(new Uint8Array(await fetchBuffer(url)));
      const sheet = book.Sheets.TL;
      if (!sheet) throw new Error(`${item.file.title} に調査産業計（TL）のシートがありません`);
      const table = parseLongWageSheet(XLSX.utils.sheet_to_json(sheet, { header: 1, raw: true, defval: "" }) as Cell[][]);
      if (!table || !checkHeading(key, table.heading)) {
        throw new Error(`${item.file.title} の形式が想定と違います（${table?.heading ?? "見出しなし"}）`);
      }
      values.push(...wageTableValues(key, table, url));
    }
    const amount = chosen.find((c) => c.key === "amounts") as Chosen;
    const amountUrl = estatDownloadUrl(amount.file);
    const amountRows = parseLongAmountCsv(decodeText(await fetchBuffer(amountUrl)));
    if (!amountRows) throw new Error("実数・指数累積データ（実数）の形式が想定と違います");
    values.push(...amountValues(amountRows, amountUrl));

    const codes = Object.values(CPI_CODES);
    for (const key of ["cpi.monthly.index", "cpi.monthly.yoy", "cpi.annual.index", "cpi.annual.yoy"] as const) {
      const item = chosen.find((c) => c.key === key) as Chosen;
      const url = estatDownloadUrl(item.file);
      const series = parseCpiLongCsv(decodeText(await fetchBuffer(url)), codes);
      if (!series) throw new Error(`${item.file.title} の形式が想定と違います`);
      values.push(...cpiValues(series, key.endsWith("index") ? "index" : "yoy", url));
    }

    await client.query("BEGIN");
    const count = await upsertValues(client, values);
    for (const item of chosen) {
      await client.query(
        `INSERT INTO stat_sources (source, file_key, title, url, listing_url, survey_period, updated_on, fetched_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, NOW())
         ON CONFLICT (source, file_key) DO UPDATE SET title = EXCLUDED.title, url = EXCLUDED.url,
           listing_url = EXCLUDED.listing_url, survey_period = EXCLUDED.survey_period,
           updated_on = EXCLUDED.updated_on, fetched_at = NOW()`,
        [LONG_IMPORT_KEY, item.key, item.file.title, estatDownloadUrl(item.file), item.listingUrl, item.file.surveyPeriod, item.file.updatedOn]
      );
    }
    await client.query(
      `INSERT INTO cpi_imports (area, source_hash, latest_ym, row_count, imported_at)
       VALUES ($1, $2, $3, $4, NOW())
       ON CONFLICT (area) DO UPDATE SET source_hash = EXCLUDED.source_hash,
         latest_ym = EXCLUDED.latest_ym, row_count = EXCLUDED.row_count, imported_at = NOW()`,
      [LONG_IMPORT_KEY, fingerprint, 0, count]
    );
    await logImport(client, LONG_IMPORT_KEY, "imported", `${chosen.length} files`, count);
    await client.query("COMMIT");
    return { status: "imported", files: chosen.length, values: count };
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    await logImport(client, LONG_IMPORT_KEY, "failed", String(error), null).catch(() => {});
    throw error;
  } finally {
    client.release();
    await pool.end();
  }
}
