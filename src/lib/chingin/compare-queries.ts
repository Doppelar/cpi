import "server-only";
import { unstable_cache } from "next/cache";
import { sql } from "@/lib/db";
import { STATS_CACHE_TAG } from "../stats/queries";
import type { Point, SeriesSet } from "./compare";
import { LONG_IMPORT_KEY } from "./long-import";

const cacheOptions = { revalidate: 3600, tags: [STATS_CACHE_TAG] };

const missing = (error: unknown) => {
  if (/does not exist/i.test(String(error))) return [] as Record<string, unknown>[];
  throw error;
};

/** 比較に使う系列（1990年以降。CPI は賃金と重ねる分だけ） */
export const COMPARE_INDICATORS = [
  ...["total", "scheduled"].flatMap((section) =>
    ["all", "general", "part"].flatMap((worker) =>
      ["index", "yoy", "amount"].map((kind) => `wage.${section}.${worker}.${kind}`)
    )
  ),
  "wage.total.all.real_yoy",
  "wage.total.general.real_yoy",
  "wage.total.part.real_yoy",
  "wage.total.all.real_index",
  "cpi.all.index",
  "cpi.all.yoy",
  "cpi.ex_imputed.index",
  "cpi.ex_imputed.yoy",
];

/** 系列をまとめて読む（[期間, 値, 速報] の配列にして小さくする） */
export const getCompareSeries = unstable_cache(
  async (): Promise<SeriesSet> => {
    const rows = await sql()`
      SELECT indicator, period, value, status FROM stat_values
      WHERE indicator = ANY(${COMPARE_INDICATORS}) AND dimension = '' AND period >= '1990'
      ORDER BY indicator, period`.catch(missing);
    const set: SeriesSet = {};
    for (const row of rows) {
      const id = String(row.indicator);
      const value = Number(row.value);
      if (!Number.isFinite(value)) continue;
      // REAL（単精度）の誤差を、公表の桁（小数1桁・円は整数）に戻す
      const rounded = id.endsWith(".amount") ? Math.round(value) : Math.round(value * 10) / 10;
      (set[id] ??= []).push([String(row.period), rounded, row.status === "preliminary" ? 1 : 0] as Point);
    }
    return set;
  },
  ["chingin-compare-series"],
  cacheOptions
);

export type LatestMeta = { indicator: string; period: string; status: string; sourceUrl: string; fetchedAt: string };

/** 最新月の値の出典と取得日時 */
export const getLatestMeta = unstable_cache(
  async (indicators: string[]): Promise<LatestMeta[]> => {
    const rows = await sql()`
      SELECT DISTINCT ON (indicator) indicator, period, status, source_url, fetched_at FROM stat_values
      WHERE indicator = ANY(${indicators}) AND dimension = '' AND period ~ '^[0-9]{4}-[0-9]{2}$'
      ORDER BY indicator, period DESC`.catch(missing);
    return rows.map((row) => ({
      indicator: String(row.indicator),
      period: String(row.period),
      status: String(row.status),
      sourceUrl: String(row.source_url),
      fetchedAt: new Date(String(row.fetched_at)).toISOString(),
    }));
  },
  ["chingin-compare-latest"],
  cacheOptions
);

export type SourceFile = {
  key: string;
  title: string;
  url: string;
  listingUrl: string;
  surveyPeriod: string | null;
  updatedOn: string | null;
  fetchedAt: string;
};

/** 長期時系列のファイル（e-Stat）の名前・更新日・取得日時 */
export const getSourceFiles = unstable_cache(
  async (): Promise<SourceFile[]> => {
    const rows = await sql()`
      SELECT file_key, title, url, listing_url, survey_period, to_char(updated_on, 'YYYY-MM-DD') AS updated_on, fetched_at
      FROM stat_sources WHERE source = ${LONG_IMPORT_KEY} ORDER BY file_key`.catch(missing);
    return rows.map((row) => ({
      key: String(row.file_key),
      title: String(row.title),
      url: String(row.url),
      listingUrl: String(row.listing_url),
      surveyPeriod: row.survey_period == null ? null : String(row.survey_period),
      updatedOn: row.updated_on == null ? null : String(row.updated_on),
      fetchedAt: new Date(String(row.fetched_at)).toISOString(),
    }));
  },
  ["chingin-compare-sources"],
  cacheOptions
);

export type ImportState = { source: string; status: string; ranAt: string; message: string | null };

/** 取り込みの最新の結果（失敗していたら画面で知らせる） */
export const getImportStates = unstable_cache(
  async (sources: string[]): Promise<ImportState[]> => {
    const rows = await sql()`
      SELECT DISTINCT ON (source) source, status, ran_at, message FROM stat_import_log
      WHERE source = ANY(${sources}) ORDER BY source, ran_at DESC`.catch(missing);
    return rows.map((row) => ({
      source: String(row.source),
      status: String(row.status),
      ranAt: new Date(String(row.ran_at)).toISOString(),
      message: row.message == null ? null : String(row.message),
    }));
  },
  ["chingin-compare-import-states"],
  cacheOptions
);
