import "server-only";
import { unstable_cache } from "next/cache";
import { fetchItemsWindow, fetchRetailItemAllAreas, fetchRetailSeries } from "./estat";
import { importRetail } from "./import";
import type { RetailMeta, RetailPoint } from "./parse";
import { RETAIL_STATS_DATA_ID } from "./source";
import {
  type BrandChangesDoc,
  type ItemListDoc,
  readDocument,
  readFoodWindow,
  readMeta,
  readItemAllAreas,
  readSeries,
  type StoredDocument,
  writeFoodWindow,
  writeItemAllAreas,
  writeSeries,
} from "./store";

export const RETAIL_CACHE_TAG = "retail";

/** メタ情報（まだ取り込んでいなければ、その場で1回取り込む） */
export const getRetailMeta = unstable_cache(
  async (): Promise<{ meta: RetailMeta; fetchedAt: string }> => {
    const stored = await readMeta(RETAIL_STATS_DATA_ID);
    if (stored) return stored;
    await importRetail();
    const imported = await readMeta(RETAIL_STATS_DATA_ID);
    if (!imported) throw new Error("統計表のメタ情報を保存できませんでした");
    return imported;
  },
  ["retail-meta"],
  { revalidate: 3600, tags: [RETAIL_CACHE_TAG] }
);

export const getRetailDocuments = unstable_cache(
  async (): Promise<{
    brandChanges: StoredDocument<BrandChangesDoc> | null;
    itemList: StoredDocument<ItemListDoc> | null;
  }> => {
    const [brandChanges, itemList] = await Promise.all([
      readDocument<BrandChangesDoc>("brand-changes"),
      readDocument<ItemListDoc>("item-list"),
    ]);
    return { brandChanges, itemList };
  },
  ["retail-documents"],
  { revalidate: 3600, tags: [RETAIL_CACHE_TAG] }
);

export type SeriesResult = {
  points: RetailPoint[];
  /** 価格を e-Stat から取った日時（ISO） */
  fetchedAt: string | null;
  /** 統計表の更新日（このデータを取ったときの） */
  updatedDate: string | null;
  /** 統計表が更新されたのに取り直せず、前に保存した値を出している */
  stale: boolean;
  error: string | null;
};

/**
 * 保存済みの価格を返す。統計表が更新されていたら（または初めてなら）e-Stat から取り直して保存する。
 * 失敗はキャッシュしない（次の表示でやり直す）。
 */
const loadSeries = unstable_cache(
  async (statsDataId: string, itemCode: string, areaCode: string, updatedDate: string) => {
    const stored = await readSeries(statsDataId, itemCode, areaCode);
    if (stored && stored.updatedDate === updatedDate) return stored;
    const { meta } = await getRetailMeta();
    const points = await fetchRetailSeries(meta, itemCode, areaCode);
    const fetchedAt = await writeSeries(statsDataId, itemCode, areaCode, updatedDate, points);
    return { updatedDate, points, fetchedAt };
  },
  ["retail-series"],
  { revalidate: 86400, tags: [RETAIL_CACHE_TAG] }
);

export async function getRetailSeries(meta: RetailMeta, itemCode: string, areaCode: string): Promise<SeriesResult> {
  try {
    const series = await loadSeries(meta.statsDataId, itemCode, areaCode, meta.updatedDate);
    return { ...series, stale: false, error: null };
  } catch (error) {
    const message = error instanceof Error ? error.message : "価格を取得できませんでした";
    console.error("小売物価の取得に失敗しました", { itemCode, areaCode, message });
    const stored = await readSeries(meta.statsDataId, itemCode, areaCode).catch(() => null);
    if (stored) return { ...stored, stale: true, error: message };
    return { points: [], fetchedAt: null, updatedDate: null, stale: false, error: message };
  }
}

export type ItemAllAreasResult = {
  /** 地域コード → 価格（古い順） */
  series: Record<string, RetailPoint[]>;
  fetchedAt: string | null;
  stale: boolean;
  error: string | null;
};

/** キャッシュ（1件2MBまで）に収まるよう、注記の文章を落として記号だけ残す */
function compact(series: Record<string, RetailPoint[]>): Record<string, RetailPoint[]> {
  return Object.fromEntries(
    Object.entries(series).map(([area, points]) => [
      area,
      points.map(({ ym, value, mark, unit }) => ({ ym, value, mark, note: null, unit })),
    ])
  );
}

/** 品目の全都市分。統計表が更新されていたら（または初めてなら）まとめて取り直す */
const loadItemAllAreas = unstable_cache(
  async (statsDataId: string, itemCode: string, updatedDate: string) => {
    const stored = await readItemAllAreas(statsDataId, itemCode);
    if (stored && stored.updatedDate === updatedDate) return { ...stored, series: compact(stored.series) };
    const { meta } = await getRetailMeta();
    const series = await fetchRetailItemAllAreas(meta, itemCode);
    const fetchedAt = await writeItemAllAreas(statsDataId, itemCode, updatedDate, series);
    return { updatedDate, fetchedAt, series: compact(Object.fromEntries(series)) };
  },
  ["retail-item-all-areas"],
  { revalidate: 86400, tags: [RETAIL_CACHE_TAG] }
);

export async function getRetailItemAllAreas(meta: RetailMeta, itemCode: string): Promise<ItemAllAreasResult> {
  try {
    const result = await loadItemAllAreas(meta.statsDataId, itemCode, meta.updatedDate);
    return { series: result.series, fetchedAt: result.fetchedAt, stale: false, error: null };
  } catch (error) {
    const message = error instanceof Error ? error.message : "価格を取得できませんでした";
    console.error("小売物価（全都市）の取得に失敗しました", { itemCode, message });
    const stored = await readItemAllAreas(meta.statsDataId, itemCode).catch(() => null);
    if (stored) return { series: stored.series, fetchedAt: stored.fetchedAt, stale: true, error: message };
    return { series: {}, fetchedAt: null, stale: false, error: message };
  }
}

export type FoodWindowResult = {
  data: Record<string, RetailPoint[]>;
  fetchedAt: string | null;
  stale: boolean;
  error: string | null;
};

/**
 * 1つの都市の、対象品目すべての価格（fromYm〜最新月）。
 * 統計表が更新されたか、必要な月が保存した範囲より前なら取り直す。失敗はキャッシュしない。
 */
const loadFoodWindow = unstable_cache(
  async (statsDataId: string, areaCode: string, fromYm: number, updatedDate: string, itemCodes: string[]) => {
    const stored = await readFoodWindow(statsDataId, areaCode);
    if (stored && stored.updatedDate === updatedDate && stored.fromYm <= fromYm) {
      return { fetchedAt: stored.fetchedAt, data: compact(stored.data) };
    }
    const { meta } = await getRetailMeta();
    const toYm = meta.times.at(-1)?.ym ?? fromYm;
    const map = await fetchItemsWindow(meta, itemCodes, areaCode, fromYm, toYm);
    const data = Object.fromEntries(map);
    const fetchedAt = await writeFoodWindow(statsDataId, areaCode, fromYm, toYm, updatedDate, data);
    return { fetchedAt, data: compact(data) };
  },
  ["retail-food-window"],
  { revalidate: 86400, tags: [RETAIL_CACHE_TAG] }
);

export async function getFoodWindow(
  meta: RetailMeta,
  areaCode: string,
  fromYm: number,
  itemCodes: string[]
): Promise<FoodWindowResult> {
  try {
    const result = await loadFoodWindow(meta.statsDataId, areaCode, fromYm, meta.updatedDate, itemCodes);
    return { ...result, stale: false, error: null };
  } catch (error) {
    const message = error instanceof Error ? error.message : "価格を取得できませんでした";
    console.error("小売物価（飲食料品全体）の取得に失敗しました", { areaCode, message });
    const stored = await readFoodWindow(meta.statsDataId, areaCode).catch(() => null);
    if (stored) return { data: compact(stored.data), fetchedAt: stored.fetchedAt, stale: true, error: message };
    return { data: {}, fetchedAt: null, stale: false, error: message };
  }
}
