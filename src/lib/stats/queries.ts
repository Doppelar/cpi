import "server-only";
import { unstable_cache } from "next/cache";
import { sql } from "@/lib/db";

export const STATS_CACHE_TAG = "stats";

export type StoredValue = {
  indicator: string;
  period: string;
  dimension: string;
  value: number;
  status: "preliminary" | "final";
  sourceUrl: string;
};

function emptyIfMissing<T>(error: unknown): T[] {
  if (/does not exist/i.test(String(error))) return [];
  throw error;
}

/** 指標IDの頭（例: "wage."）で値をまとめて読む（期間の古い順） */
export const getStatValues = unstable_cache(
  async (prefix: string): Promise<StoredValue[]> => {
    const rows = await sql()`
      SELECT indicator, period, dimension, value, status, source_url FROM stat_values
      WHERE indicator LIKE ${`${prefix}%`} ORDER BY indicator, period, dimension`.catch(
      emptyIfMissing<Record<string, unknown>>
    );
    return rows.map((row) => ({
      indicator: String(row.indicator),
      period: String(row.period),
      dimension: String(row.dimension ?? ""),
      value: Number(row.value),
      status: row.status === "preliminary" ? "preliminary" : "final",
      sourceUrl: String(row.source_url),
    }));
  },
  ["stat-values"],
  { revalidate: 3600, tags: [STATS_CACHE_TAG] }
);

/** 最後に取り込んだ日時（出典の表示に使う） */
export const getLastImport = unstable_cache(
  async (source: string): Promise<string | null> => {
    const rows = await sql()`
      SELECT ran_at FROM stat_import_log WHERE source = ${source} AND status = 'imported'
      ORDER BY ran_at DESC LIMIT 1`.catch(emptyIfMissing<Record<string, unknown>>);
    return rows[0]?.ran_at ? new Date(String(rows[0].ran_at)).toISOString() : null;
  },
  ["stat-last-import"],
  { revalidate: 3600, tags: [STATS_CACHE_TAG] }
);

/**
 * 指標IDを指定して読む。dimensions を渡すとその内訳だけ（"" は内訳なし）。
 * 1つのキャッシュが大きくなりすぎないよう、ページでは必要な分だけ読む。
 */
export const getIndicatorValues = unstable_cache(
  async (indicators: string[], dimensions: string[] | null = [""]): Promise<StoredValue[]> => {
    const rows = await (dimensions
      ? sql()`
        SELECT indicator, period, dimension, value, status, source_url FROM stat_values
        WHERE indicator = ANY(${indicators}) AND dimension = ANY(${dimensions}) ORDER BY indicator, dimension, period`
      : sql()`
        SELECT indicator, period, dimension, value, status, source_url FROM stat_values
        WHERE indicator = ANY(${indicators}) ORDER BY indicator, dimension, period`
    ).catch(emptyIfMissing<Record<string, unknown>>);
    return rows.map((row) => ({
      indicator: String(row.indicator),
      period: String(row.period),
      dimension: String(row.dimension ?? ""),
      value: Number(row.value),
      status: row.status === "preliminary" ? "preliminary" : "final",
      sourceUrl: String(row.source_url),
    }));
  },
  ["stat-indicator-values"],
  { revalidate: 3600, tags: [STATS_CACHE_TAG] }
);

/** ある期間の、内訳ごとの値（都道府県ランキングなど） */
export const getDimensionValues = unstable_cache(
  async (indicator: string, periods: string[]): Promise<StoredValue[]> => {
    const rows = await sql()`
      SELECT indicator, period, dimension, value, status, source_url FROM stat_values
      WHERE indicator = ${indicator} AND period = ANY(${periods}) AND dimension <> '' ORDER BY period, dimension`.catch(
      emptyIfMissing<Record<string, unknown>>
    );
    return rows.map((row) => ({
      indicator: String(row.indicator),
      period: String(row.period),
      dimension: String(row.dimension ?? ""),
      value: Number(row.value),
      status: row.status === "preliminary" ? "preliminary" : "final",
      sourceUrl: String(row.source_url),
    }));
  },
  ["stat-dimension-values"],
  { revalidate: 3600, tags: [STATS_CACHE_TAG] }
);
