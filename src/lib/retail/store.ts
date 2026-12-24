import "server-only";
import { schemaOnce, sql } from "@/lib/db";
import type { BrandChange, ItemSpec, RetailMeta, RetailPoint } from "./parse";

export const RETAIL_SCHEMA = [
  `CREATE TABLE IF NOT EXISTS retail_meta (
    stats_data_id TEXT PRIMARY KEY,
    updated_date TEXT NOT NULL,
    meta JSONB NOT NULL,
    fetched_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
  `CREATE TABLE IF NOT EXISTS retail_documents (
    key TEXT PRIMARY KEY,
    source_url TEXT NOT NULL,
    source_hash TEXT NOT NULL,
    data JSONB NOT NULL,
    fetched_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
  `CREATE TABLE IF NOT EXISTS retail_series (
    stats_data_id TEXT NOT NULL,
    item_code TEXT NOT NULL,
    area_code TEXT NOT NULL,
    updated_date TEXT NOT NULL,
    points JSONB NOT NULL,
    fetched_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (stats_data_id, item_code, area_code)
  )`,
];

export const ensureRetailSchema = schemaOnce(RETAIL_SCHEMA);

const missing = (error: unknown) => /does not exist/i.test(String(error));

export type StoredMeta = { meta: RetailMeta; fetchedAt: string };

export async function readMeta(statsDataId: string): Promise<StoredMeta | null> {
  const rows = await sql()`SELECT meta, fetched_at FROM retail_meta WHERE stats_data_id = ${statsDataId}`.catch(
    (error) => {
      if (missing(error)) return [];
      throw error;
    }
  );
  if (!rows[0]) return null;
  return { meta: rows[0].meta as RetailMeta, fetchedAt: new Date(rows[0].fetched_at as string).toISOString() };
}

export async function writeMeta(meta: RetailMeta): Promise<void> {
  await ensureRetailSchema();
  await sql()`
    INSERT INTO retail_meta (stats_data_id, updated_date, meta, fetched_at)
    VALUES (${meta.statsDataId}, ${meta.updatedDate}, ${JSON.stringify(meta)}::jsonb, NOW())
    ON CONFLICT (stats_data_id) DO UPDATE
      SET updated_date = EXCLUDED.updated_date, meta = EXCLUDED.meta, fetched_at = EXCLUDED.fetched_at`;
}

export type BrandChangesDoc = { changes: BrandChange[]; skippedSheets: string[] };
export type ItemListDoc = { asOfYm: number | null; specs: ItemSpec[] };
export type DocumentKey = "brand-changes" | "item-list";

export type StoredDocument<T> = { sourceUrl: string; sourceHash: string; data: T; fetchedAt: string };

export async function readDocument<T>(key: DocumentKey): Promise<StoredDocument<T> | null> {
  const rows = await sql()`
    SELECT source_url, source_hash, data, fetched_at FROM retail_documents WHERE key = ${key}`.catch((error) => {
    if (missing(error)) return [];
    throw error;
  });
  if (!rows[0]) return null;
  return {
    sourceUrl: String(rows[0].source_url),
    sourceHash: String(rows[0].source_hash),
    data: rows[0].data as T,
    fetchedAt: new Date(rows[0].fetched_at as string).toISOString(),
  };
}

export async function writeDocument(key: DocumentKey, sourceUrl: string, sourceHash: string, data: unknown) {
  await ensureRetailSchema();
  await sql()`
    INSERT INTO retail_documents (key, source_url, source_hash, data, fetched_at)
    VALUES (${key}, ${sourceUrl}, ${sourceHash}, ${JSON.stringify(data)}::jsonb, NOW())
    ON CONFLICT (key) DO UPDATE
      SET source_url = EXCLUDED.source_url, source_hash = EXCLUDED.source_hash,
          data = EXCLUDED.data, fetched_at = EXCLUDED.fetched_at`;
}

export type StoredSeries = { updatedDate: string; points: RetailPoint[]; fetchedAt: string };

export async function readSeries(statsDataId: string, itemCode: string, areaCode: string): Promise<StoredSeries | null> {
  const rows = await sql()`
    SELECT updated_date, points, fetched_at FROM retail_series
    WHERE stats_data_id = ${statsDataId} AND item_code = ${itemCode} AND area_code = ${areaCode}`.catch((error) => {
    if (missing(error)) return [];
    throw error;
  });
  if (!rows[0]) return null;
  return {
    updatedDate: String(rows[0].updated_date),
    points: rows[0].points as RetailPoint[],
    fetchedAt: new Date(rows[0].fetched_at as string).toISOString(),
  };
}

export async function writeSeries(
  statsDataId: string,
  itemCode: string,
  areaCode: string,
  updatedDate: string,
  points: RetailPoint[]
): Promise<string> {
  await ensureRetailSchema();
  const rows = await sql()`
    INSERT INTO retail_series (stats_data_id, item_code, area_code, updated_date, points, fetched_at)
    VALUES (${statsDataId}, ${itemCode}, ${areaCode}, ${updatedDate}, ${JSON.stringify(points)}::jsonb, NOW())
    ON CONFLICT (stats_data_id, item_code, area_code) DO UPDATE
      SET updated_date = EXCLUDED.updated_date, points = EXCLUDED.points, fetched_at = EXCLUDED.fetched_at
    RETURNING fetched_at`;
  return new Date(rows[0].fetched_at as string).toISOString();
}
