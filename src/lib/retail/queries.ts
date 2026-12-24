import "server-only";
import { unstable_cache } from "next/cache";
import { fetchItemsAtMonths, fetchItemsWindow, fetchRetailItemAllAreas, fetchRetailSeries } from "./estat";
import { importRetail } from "./import";
import type { RetailMeta, RetailPoint } from "./parse";
import { addMonths } from "./reflection";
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

/** 価格だけの短い形（最初の月と、そこから1か月ずつの値）。キャッシュ（1件2MBまで）に収める */
type PackedSeries = { start: number; values: (number | null)[]; unit: string | null };

export function packSeries(points: readonly RetailPoint[]): PackedSeries | null {
  if (points.length === 0) return null;
  const start = points[0].ym;
  const values: (number | null)[] = [];
  const byYm = new Map(points.map((point) => [point.ym, point.value]));
  for (let ym = start; ym <= points[points.length - 1].ym; ym = addMonths(ym, 1)) values.push(byYm.get(ym) ?? null);
  const units = new Set(points.map((point) => point.unit).filter(Boolean));
  return { start, values, unit: units.size === 1 ? [...units][0] : null };
}

export function unpackSeries(packed: PackedSeries): RetailPoint[] {
  return packed.values.map((value, index) => ({
    ym: addMonths(packed.start, index),
    value,
    mark: null,
    note: null,
    unit: packed.unit,
  }));
}

/** 保存した値が短い形か（前の形で保存した値は取り直す） */
function isPacked(data: unknown): data is Record<string, PackedSeries> {
  if (data == null || typeof data !== "object") return false;
  const first = Object.values(data as Record<string, unknown>)[0] as PackedSeries | undefined;
  return first == null || (typeof first.start === "number" && Array.isArray(first.values));
}

const pack = (data: Record<string, RetailPoint[]>) =>
  Object.fromEntries(
    Object.entries(data)
      .map(([code, points]) => [code, packSeries(points)] as const)
      .filter((entry): entry is readonly [string, PackedSeries] => entry[1] != null)
  );

/**
 * 1つの都市の、飲食料品の全品目・全期間の価格。
 * 統計表が更新されていたら取り直す（品目を100個ずつ、数回に分けて呼ぶ）。失敗はキャッシュしない。
 */
const loadFoodData = unstable_cache(
  async (statsDataId: string, areaCode: string, updatedDate: string, itemCodes: string[]) => {
    const { meta } = await getRetailMeta();
    const fromYm = meta.times[0].ym;
    const stored = await readFoodWindow(statsDataId, areaCode);
    if (stored && stored.updatedDate === updatedDate && stored.fromYm <= fromYm && isPacked(stored.data)) {
      return { fetchedAt: stored.fetchedAt, packed: stored.data };
    }
    const toYm = meta.times[meta.times.length - 1].ym;
    const data = Object.fromEntries(await fetchItemsWindow(meta, itemCodes, areaCode, fromYm, toYm));
    const packed = pack(data);
    const fetchedAt = await writeFoodWindow(statsDataId, areaCode, fromYm, toYm, updatedDate, packed);
    return { fetchedAt, packed };
  },
  ["retail-food-data"],
  { revalidate: 86400, tags: [RETAIL_CACHE_TAG] }
);

export async function getFoodData(meta: RetailMeta, areaCode: string, itemCodes: string[]): Promise<FoodWindowResult> {
  const unpack = (packed: Record<string, PackedSeries>) =>
    Object.fromEntries(Object.entries(packed).map(([code, series]) => [code, unpackSeries(series)]));
  try {
    const result = await loadFoodData(meta.statsDataId, areaCode, meta.updatedDate, itemCodes);
    return { data: unpack(result.packed), fetchedAt: result.fetchedAt, stale: false, error: null };
  } catch (error) {
    const message = error instanceof Error ? error.message : "価格を取得できませんでした";
    console.error("小売物価（飲食料品全体）の取得に失敗しました", { areaCode, message });
    const stored = await readFoodWindow(meta.statsDataId, areaCode).catch(() => null);
    if (stored && isPacked(stored.data)) {
      return { data: unpack(stored.data), fetchedAt: stored.fetchedAt, stale: true, error: message };
    }
    return { data: {}, fetchedAt: null, stale: false, error: message };
  }
}

/** 地図用の保存の形: 月の並びと、都市 → 品目 → [価格, 単位] の並び（月の並びにそろえる） */
type PackedRegional = { yms: number[]; data: Record<string, Record<string, [number | null, string][]>> };

const REGIONAL_KEY = "regional:capitals";

function isPackedRegional(data: unknown, yms: readonly number[]): data is PackedRegional {
  if (data == null || typeof data !== "object") return false;
  const packed = data as Partial<PackedRegional>;
  return Array.isArray(packed.yms) && packed.yms.join() === yms.join() && packed.data != null;
}

function unpackRegional(packed: PackedRegional): Record<string, Record<string, RetailPoint[]>> {
  return Object.fromEntries(
    Object.entries(packed.data).map(([area, items]) => [
      area,
      Object.fromEntries(
        Object.entries(items).map(([item, values]) => [
          item,
          values.flatMap(([value, unit], index) =>
            value == null ? [] : [{ ym: packed.yms[index], value, mark: null, note: null, unit }]
          ),
        ])
      ),
    ])
  );
}

/**
 * 地図用: 都道府県庁所在市の、飲食料品の全品目について、指定した月だけの価格。
 * 統計表が更新されていたら取り直す。失敗はキャッシュしない。
 */
const loadRegionalData = unstable_cache(
  async (statsDataId: string, updatedDate: string, itemCodes: string[], areaCodes: string[], yms: number[]) => {
    const { meta } = await getRetailMeta();
    const stored = await readFoodWindow(statsDataId, REGIONAL_KEY);
    if (stored && stored.updatedDate === updatedDate && isPackedRegional(stored.data, yms)) {
      return { fetchedAt: stored.fetchedAt, packed: stored.data };
    }
    const fetched = await fetchItemsAtMonths(meta, itemCodes, areaCodes, yms);
    const packed: PackedRegional = { yms, data: {} };
    for (const [area, byItem] of fetched) {
      packed.data[area] = {};
      for (const [item, points] of byItem) {
        packed.data[area][item] = yms.map((ym) => {
          const point = points.find((entry) => entry.ym === ym);
          return [point?.value ?? null, point?.unit ?? ""];
        });
      }
    }
    const fetchedAt = await writeFoodWindow(statsDataId, REGIONAL_KEY, Math.min(...yms), Math.max(...yms), updatedDate, packed);
    return { fetchedAt, packed };
  },
  ["retail-regional-data"],
  { revalidate: 86400, tags: [RETAIL_CACHE_TAG] }
);

export type RegionalDataResult = {
  data: Record<string, Record<string, RetailPoint[]>>;
  fetchedAt: string | null;
  stale: boolean;
  error: string | null;
};

export async function getRegionalData(
  meta: RetailMeta,
  itemCodes: string[],
  areaCodes: string[],
  yms: number[]
): Promise<RegionalDataResult> {
  try {
    const result = await loadRegionalData(meta.statsDataId, meta.updatedDate, itemCodes, areaCodes, yms);
    return { data: unpackRegional(result.packed), fetchedAt: result.fetchedAt, stale: false, error: null };
  } catch (error) {
    const message = error instanceof Error ? error.message : "価格を取得できませんでした";
    console.error("小売物価（地図用）の取得に失敗しました", { message });
    const stored = await readFoodWindow(meta.statsDataId, REGIONAL_KEY).catch(() => null);
    if (stored && stored.data && typeof stored.data === "object" && "yms" in (stored.data as object)) {
      return { data: unpackRegional(stored.data as PackedRegional), fetchedAt: stored.fetchedAt, stale: true, error: message };
    }
    return { data: {}, fetchedAt: null, stale: false, error: message };
  }
}
