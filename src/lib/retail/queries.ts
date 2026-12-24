import "server-only";
import { unstable_cache } from "next/cache";
import { fetchRetailSeries } from "./estat";
import { importRetail } from "./import";
import type { RetailMeta, RetailPoint } from "./parse";
import { RETAIL_STATS_DATA_ID } from "./source";
import {
  type BrandChangesDoc,
  type ItemListDoc,
  readDocument,
  readMeta,
  readSeries,
  type StoredDocument,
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
