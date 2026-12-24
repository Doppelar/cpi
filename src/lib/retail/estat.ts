import "server-only";
import {
  EStatApiError,
  parseMetaInfo,
  parseStatsData,
  type RetailMeta,
  type RetailPoint,
  type StatsPoint,
} from "./parse";
import { ESTAT_API_BASE, RETAIL_STATS_DATA_ID } from "./source";

/** 1回で受け取る最大件数（e-Stat の上限は 100,000 件） */
const PAGE_LIMIT = 100000;
/** ページ送りの上限（想定外に続いたときに止める） */
const MAX_PAGES = 30;

function appId(): string {
  const id = process.env.ESTAT_APP_ID?.trim();
  if (!id) throw new EStatApiError("ESTAT_APP_ID が設定されていません", null);
  return id;
}

/**
 * e-Stat API を呼ぶ。アプリケーションIDを含む URL は、エラーの文章にもログにも出さない。
 * 通信の失敗と 5xx は1回だけやり直す。
 */
async function callApi(path: string, params: Record<string, string>): Promise<unknown> {
  const url = new URL(path, ESTAT_API_BASE);
  url.search = new URLSearchParams({ appId: appId(), lang: "J", ...params }).toString();
  let lastError: EStatApiError | null = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    let response: Response;
    try {
      response = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(30000) });
    } catch (error) {
      const kind = error instanceof Error ? error.name : "Error";
      lastError = new EStatApiError(`e-Stat API に接続できませんでした（${kind}）`, null);
      continue;
    }
    if (response.status >= 500) {
      lastError = new EStatApiError(`e-Stat API が HTTP ${response.status} を返しました`, null);
      continue;
    }
    if (!response.ok) {
      throw new EStatApiError(`e-Stat API が HTTP ${response.status} を返しました`, null);
    }
    try {
      return await response.json();
    } catch {
      throw new EStatApiError("e-Stat API の応答を JSON として読めませんでした", null);
    }
  }
  throw lastError ?? new EStatApiError("e-Stat API を呼べませんでした", null);
}

/** 統計表のメタ情報（表題・更新日・品目・地域・年月）を取る */
export async function fetchRetailMeta(statsDataId = RETAIL_STATS_DATA_ID): Promise<RetailMeta> {
  return parseMetaInfo(await callApi("getMetaInfo", { statsDataId, explanationGetFlg: "Y" }));
}

/** 品目（と都市）を絞って全期間の値を取る（NEXT_KEY でページを送る） */
async function fetchValues(meta: RetailMeta, itemCode: string, areaCode: string | null): Promise<StatsPoint[]> {
  const timeCodes = new Map(meta.times.map((time) => [time.code, time.ym]));
  const points: StatsPoint[] = [];
  let start = 1;
  for (let page = 0; page < MAX_PAGES; page++) {
    const json = await callApi("getStatsData", {
      statsDataId: meta.statsDataId,
      cdTab: meta.tabCode,
      cdCat01: meta.cat01Code,
      cdCat02: itemCode,
      ...(areaCode ? { cdArea: areaCode } : {}),
      metaGetFlg: "N",
      cntGetFlg: "N",
      explanationGetFlg: "N",
      annotationGetFlg: "Y",
      sectionHeaderFlg: "1",
      replaceSpChars: "0",
      limit: String(PAGE_LIMIT),
      startPosition: String(start),
    });
    const result = parseStatsData(json, timeCodes);
    points.push(...result.points);
    if (result.nextKey == null) return points;
    start = result.nextKey;
  }
  throw new EStatApiError("e-Stat API のページ送りが終わりませんでした", null);
}

/** 地域ごとに分け、同じ月が重なったら後の値を使い、古い順に並べる */
function groupByArea(points: readonly StatsPoint[], fallbackArea: string | null): Map<string, RetailPoint[]> {
  const byArea = new Map<string, Map<number, RetailPoint>>();
  for (const { area, item: _item, ...point } of points) {
    const key = area ?? fallbackArea;
    if (!key) continue;
    if (!byArea.has(key)) byArea.set(key, new Map());
    byArea.get(key)!.set(point.ym, point);
  }
  return new Map([...byArea].map(([area, months]) => [area, [...months.values()].sort((a, b) => a.ym - b.ym)]));
}

/** 1つの品目・1つの都市の全期間の価格を取る */
export async function fetchRetailSeries(meta: RetailMeta, itemCode: string, areaCode: string): Promise<RetailPoint[]> {
  return groupByArea(await fetchValues(meta, itemCode, areaCode), areaCode).get(areaCode) ?? [];
}

/** 1つの品目の全都市・全期間の価格を1回（必要ならページ送り）で取る */
export async function fetchRetailItemAllAreas(meta: RetailMeta, itemCode: string): Promise<Map<string, RetailPoint[]>> {
  return groupByArea(await fetchValues(meta, itemCode, null), null);
}

/** 1回に指定する品目の数（e-Stat はパラメータ1つにつき100個まで） */
const ITEMS_PER_CALL = 100;

/**
 * 1つの都市の、複数の品目の価格を、指定した月の範囲だけ取る（品目は100個ずつに分けて呼ぶ）。
 * 年月の範囲は、メタ情報の時間コードで指定する（コードの形は決め打ちしない）。
 */
export async function fetchItemsWindow(
  meta: RetailMeta,
  itemCodes: readonly string[],
  areaCode: string,
  fromYm: number,
  toYm: number
): Promise<Map<string, RetailPoint[]>> {
  const timeCodes = new Map(meta.times.map((time) => [time.code, time.ym]));
  const inRange = meta.times.filter((time) => time.ym >= fromYm && time.ym <= toYm);
  if (inRange.length === 0) return new Map();
  const result = new Map<string, RetailPoint[]>();
  for (let index = 0; index < itemCodes.length; index += ITEMS_PER_CALL) {
    const chunk = itemCodes.slice(index, index + ITEMS_PER_CALL);
    let start = 1;
    for (let page = 0; page < MAX_PAGES; page++) {
      const json = await callApi("getStatsData", {
        statsDataId: meta.statsDataId,
        cdTab: meta.tabCode,
        cdCat01: meta.cat01Code,
        cdCat02: chunk.join(","),
        cdArea: areaCode,
        cdTimeFrom: inRange[0].code,
        cdTimeTo: inRange[inRange.length - 1].code,
        metaGetFlg: "N",
        cntGetFlg: "N",
        explanationGetFlg: "N",
        annotationGetFlg: "Y",
        sectionHeaderFlg: "1",
        replaceSpChars: "0",
        limit: String(PAGE_LIMIT),
        startPosition: String(start),
      });
      const parsed = parseStatsData(json, timeCodes);
      for (const { area: _area, item, ...point } of parsed.points) {
        if (!item || point.ym < fromYm || point.ym > toYm) continue;
        if (!result.has(item)) result.set(item, []);
        result.get(item)!.push(point);
      }
      if (parsed.nextKey == null) break;
      start = parsed.nextKey;
      if (page === MAX_PAGES - 1) throw new EStatApiError("e-Stat API のページ送りが終わりませんでした", null);
    }
  }
  for (const [item, points] of result) {
    const byYm = new Map(points.map((point) => [point.ym, point]));
    result.set(item, [...byYm.values()].sort((a, b) => a.ym - b.ym));
  }
  return result;
}

/**
 * 指定した月だけを、複数の都市・品目についてまとめて取る（地図用）。
 * 品目は100個ずつに分けて呼ぶ。都市・月はカンマ区切り（100個まで）で指定する。
 * 返り値: 都市コード → 品目コード → その月々の価格（月の昇順）
 */
export async function fetchItemsAtMonths(
  meta: RetailMeta,
  itemCodes: readonly string[],
  areaCodes: readonly string[],
  yms: readonly number[]
): Promise<Map<string, Map<string, RetailPoint[]>>> {
  const timeCodes = new Map(meta.times.map((time) => [time.code, time.ym]));
  const wanted = meta.times.filter((time) => yms.includes(time.ym));
  const result = new Map<string, Map<string, RetailPoint[]>>();
  if (wanted.length === 0 || areaCodes.length === 0) return result;
  for (let index = 0; index < itemCodes.length; index += ITEMS_PER_CALL) {
    const chunk = itemCodes.slice(index, index + ITEMS_PER_CALL);
    let start = 1;
    for (let page = 0; page < MAX_PAGES; page++) {
      const json = await callApi("getStatsData", {
        statsDataId: meta.statsDataId,
        cdTab: meta.tabCode,
        cdCat01: meta.cat01Code,
        cdCat02: chunk.join(","),
        cdArea: areaCodes.join(","),
        cdTime: wanted.map((time) => time.code).join(","),
        metaGetFlg: "N",
        cntGetFlg: "N",
        explanationGetFlg: "N",
        annotationGetFlg: "Y",
        sectionHeaderFlg: "1",
        replaceSpChars: "0",
        limit: String(PAGE_LIMIT),
        startPosition: String(start),
      });
      const parsed = parseStatsData(json, timeCodes);
      for (const { area, item, ...point } of parsed.points) {
        if (!area || !item || !yms.includes(point.ym)) continue;
        if (!result.has(area)) result.set(area, new Map());
        const byItem = result.get(area)!;
        if (!byItem.has(item)) byItem.set(item, []);
        byItem.get(item)!.push(point);
      }
      if (parsed.nextKey == null) break;
      start = parsed.nextKey;
      if (page === MAX_PAGES - 1) throw new EStatApiError("e-Stat API のページ送りが終わりませんでした", null);
    }
  }
  for (const byItem of result.values()) {
    for (const [item, points] of byItem) byItem.set(item, [...new Map(points.map((p) => [p.ym, p])).values()].sort((a, b) => a.ym - b.ym));
  }
  return result;
}
