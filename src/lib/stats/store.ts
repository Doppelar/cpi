import "server-only";
import { hasIndicator } from "./catalog";

/**
 * 共通の指標テーブル。
 * - stat_values: 指標×期間ごとの最新の値（速報値は確報値で上書き）
 * - stat_revisions: 値が変わったときの前の値（改定履歴）
 * - stat_import_log: 取り込みの成功・失敗の記録
 */
/** 取り込み用の接続（query だけ使う） */
type PoolClient = { query: (text: string, params?: unknown[]) => Promise<unknown> };

export const STATS_SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS stat_values (
  indicator TEXT NOT NULL,
  period TEXT NOT NULL,
  dimension TEXT NOT NULL DEFAULT '',
  value REAL,
  status TEXT NOT NULL,
  source_url TEXT NOT NULL,
  published_at DATE,
  fetched_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (indicator, period, dimension)
);
CREATE TABLE IF NOT EXISTS stat_revisions (
  indicator TEXT NOT NULL,
  period TEXT NOT NULL,
  dimension TEXT NOT NULL DEFAULT '',
  old_value REAL,
  new_value REAL,
  old_status TEXT,
  new_status TEXT,
  revised_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS stat_revisions_key ON stat_revisions (indicator, period);
CREATE TABLE IF NOT EXISTS stat_import_log (
  id SERIAL PRIMARY KEY,
  source TEXT NOT NULL,
  status TEXT NOT NULL,
  message TEXT,
  rows INTEGER,
  ran_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS cpi_imports (
  area TEXT PRIMARY KEY,
  source_hash TEXT NOT NULL,
  latest_ym INTEGER NOT NULL,
  row_count INTEGER NOT NULL,
  imported_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
`;

export type { StatValue } from "../chingin/values";
import type { StatValue } from "../chingin/values";

/**
 * 値を書き込む。前と違う値は stat_revisions に残す。
 * 欠損（null）で既存の値を消さない。
 */
export async function upsertValues(client: PoolClient, values: readonly StatValue[]): Promise<number> {
  const rows = values.filter((row) => row.value != null);
  for (const row of rows) {
    if (!hasIndicator(row.indicator)) throw new Error(`カタログにない指標です: ${row.indicator}`);
  }
  if (rows.length === 0) return 0;
  const columns = [
    rows.map((row) => row.indicator),
    rows.map((row) => row.period),
    rows.map((row) => row.dimension ?? ""),
    rows.map((row) => row.value),
    rows.map((row) => row.status),
    rows.map((row) => row.sourceUrl),
  ];
  await client.query(
    `INSERT INTO stat_revisions (indicator, period, dimension, old_value, new_value, old_status, new_status)
     SELECT v.indicator, v.period, v.dimension, v.value, n.value, v.status, n.status
     FROM unnest($1::text[], $2::text[], $3::text[], $4::real[], $5::text[], $6::text[])
       AS n(indicator, period, dimension, value, status, source_url)
     JOIN stat_values v USING (indicator, period, dimension)
     WHERE v.value IS DISTINCT FROM n.value`,
    columns
  );
  await client.query(
    `INSERT INTO stat_values (indicator, period, dimension, value, status, source_url, fetched_at)
     SELECT *, NOW() FROM unnest($1::text[], $2::text[], $3::text[], $4::real[], $5::text[], $6::text[])
     ON CONFLICT (indicator, period, dimension) DO UPDATE SET value = EXCLUDED.value,
       status = EXCLUDED.status, source_url = EXCLUDED.source_url, fetched_at = NOW()`,
    columns
  );
  return rows.length;
}

export async function logImport(
  client: PoolClient,
  source: string,
  status: "imported" | "unchanged" | "failed",
  message: string | null,
  rows: number | null
) {
  await client.query(
    "INSERT INTO stat_import_log (source, status, message, rows) VALUES ($1, $2, $3, $4)",
    [source, status, message, rows]
  );
}
