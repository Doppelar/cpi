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
  `CREATE TABLE IF NOT EXISTS retail_item_fetches (
    stats_data_id TEXT NOT NULL,
    item_code TEXT NOT NULL,
    updated_date TEXT NOT NULL,
    area_count INTEGER NOT NULL,
    fetched_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (stats_data_id, item_code)
  )`,
  `CREATE TABLE IF NOT EXISTS retail_food_window (
    stats_data_id TEXT NOT NULL,
    area_code TEXT NOT NULL,
    from_ym INTEGER NOT NULL,
    to_ym INTEGER NOT NULL,
    updated_date TEXT NOT NULL,
    data JSONB NOT NULL,
    fetched_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (stats_data_id, area_code)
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

export type StoredItem = { updatedDate: string; fetchedAt: string; series: Record<string, RetailPoint[]> };

/** 品目の全都市分（まとめて取ったことがあれば、その記録と値） */
export async function readItemAllAreas(statsDataId: string, itemCode: string): Promise<StoredItem | null> {
  const marks = await sql()`
    SELECT updated_date, fetched_at FROM retail_item_fetches
    WHERE stats_data_id = ${statsDataId} AND item_code = ${itemCode}`.catch((error) => {
    if (missing(error)) return [];
    throw error;
  });
  if (!marks[0]) return null;
  const rows = await sql()`
    SELECT area_code, points FROM retail_series
    WHERE stats_data_id = ${statsDataId} AND item_code = ${itemCode} AND updated_date = ${String(marks[0].updated_date)}`;
  return {
    updatedDate: String(marks[0].updated_date),
    fetchedAt: new Date(marks[0].fetched_at as string).toISOString(),
    series: Object.fromEntries(rows.map((row) => [String(row.area_code), row.points as RetailPoint[]])),
  };
}

/** 品目の全都市分をまとめて保存する（都市ごとの保存も同時に新しくなる） */
export async function writeItemAllAreas(
  statsDataId: string,
  itemCode: string,
  updatedDate: string,
  series: Map<string, RetailPoint[]>
): Promise<string> {
  await ensureRetailSchema();
  const records = [...series].map(([area_code, points]) => ({ area_code, points }));
  const db = sql();
  await db`
    INSERT INTO retail_series (stats_data_id, item_code, area_code, updated_date, points, fetched_at)
    SELECT ${statsDataId}, ${itemCode}, x.area_code, ${updatedDate}, x.points, NOW()
    FROM jsonb_to_recordset(${JSON.stringify(records)}::jsonb) AS x(area_code TEXT, points JSONB)
    ON CONFLICT (stats_data_id, item_code, area_code) DO UPDATE
      SET updated_date = EXCLUDED.updated_date, points = EXCLUDED.points, fetched_at = EXCLUDED.fetched_at`;
  const rows = await db`
    INSERT INTO retail_item_fetches (stats_data_id, item_code, updated_date, area_count, fetched_at)
    VALUES (${statsDataId}, ${itemCode}, ${updatedDate}, ${records.length}, NOW())
    ON CONFLICT (stats_data_id, item_code) DO UPDATE
      SET updated_date = EXCLUDED.updated_date, area_count = EXCLUDED.area_count, fetched_at = EXCLUDED.fetched_at
    RETURNING fetched_at`;
  return new Date(rows[0].fetched_at as string).toISOString();
}

export type StoredWindow = {
  fromYm: number;
  toYm: number;
  updatedDate: string;
  fetchedAt: string;
  /** 品目コード → 価格（古い順） */
  data: Record<string, RetailPoint[]>;
};

/** 都市ごとに保存した「対象品目すべての、必要な月だけの価格」 */
export async function readFoodWindow(statsDataId: string, areaCode: string): Promise<StoredWindow | null> {
  const rows = await sql()`
    SELECT from_ym, to_ym, updated_date, data, fetched_at FROM retail_food_window
    WHERE stats_data_id = ${statsDataId} AND area_code = ${areaCode}`.catch((error) => {
    if (missing(error)) return [];
    throw error;
  });
  if (!rows[0]) return null;
  return {
    fromYm: Number(rows[0].from_ym),
    toYm: Number(rows[0].to_ym),
    updatedDate: String(rows[0].updated_date),
    fetchedAt: new Date(rows[0].fetched_at as string).toISOString(),
    data: rows[0].data as Record<string, RetailPoint[]>,
  };
}

export async function writeFoodWindow(
  statsDataId: string,
  areaCode: string,
  fromYm: number,
  toYm: number,
  updatedDate: string,
  data: Record<string, RetailPoint[]>
): Promise<string> {
  await ensureRetailSchema();
  const rows = await sql()`
    INSERT INTO retail_food_window (stats_data_id, area_code, from_ym, to_ym, updated_date, data, fetched_at)
    VALUES (${statsDataId}, ${areaCode}, ${fromYm}, ${toYm}, ${updatedDate}, ${JSON.stringify(data)}::jsonb, NOW())
    ON CONFLICT (stats_data_id, area_code) DO UPDATE
      SET from_ym = EXCLUDED.from_ym, to_ym = EXCLUDED.to_ym, updated_date = EXCLUDED.updated_date,
          data = EXCLUDED.data, fetched_at = EXCLUDED.fetched_at
    RETURNING fetched_at`;
  return new Date(rows[0].fetched_at as string).toISOString();
}
