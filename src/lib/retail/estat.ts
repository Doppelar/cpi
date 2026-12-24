import "server-only";
import {
  EStatApiError,
  parseMetaInfo,
  parseStatsData,
  type RetailMeta,
  type RetailPoint,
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

/** 1つの品目・1つの都市の全期間の価格を取る（NEXT_KEY でページを送る） */
export async function fetchRetailSeries(
  meta: RetailMeta,
  itemCode: string,
  areaCode: string
): Promise<RetailPoint[]> {
  const timeCodes = new Map(meta.times.map((time) => [time.code, time.ym]));
  const points: RetailPoint[] = [];
  let start = 1;
  for (let page = 0; page < MAX_PAGES; page++) {
    const json = await callApi("getStatsData", {
      statsDataId: meta.statsDataId,
      cdTab: meta.tabCode,
      cdCat01: meta.cat01Code,
      cdCat02: itemCode,
      cdArea: areaCode,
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
    if (result.nextKey == null) {
      const byYm = new Map(points.map((point) => [point.ym, point]));
      return [...byYm.values()].sort((a, b) => a.ym - b.ym);
    }
    start = result.nextKey;
  }
  throw new EStatApiError("e-Stat API のページ送りが終わりませんでした", null);
}
