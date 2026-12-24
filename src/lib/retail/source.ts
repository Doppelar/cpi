/**
 * 小売物価統計調査（動向編）「主要品目の都市別小売価格」の出どころ。
 *
 * 統計表ID は e-Stat API の getMetaInfo で表題・統計コードを確かめたもの
 * （2026年12月時点: 統計コード 00200571「小売物価統計調査」、
 *  表題「主要品目の都市別小売価格－都道府県庁所在市及び人口15万以上の市(2000年1月～)」）。
 * 取り込みのたびに同じ確認を行い、違う表になっていたら取り込みを止める（import.ts）。
 * 品目・地域・年月のコードはここに書かず、毎回 API のメタ情報から読む。
 */
export const RETAIL_STATS_DATA_ID = "0003421913";
export const RETAIL_STAT_CODE = "00200571";
export const RETAIL_TITLE_KEYWORD = "主要品目の都市別小売価格";

export const ESTAT_API_BASE = "https://api.e-stat.go.jp/rest/3.0/app/json/";

/** 画面に出す出典リンク（アプリケーションIDを含まない公開ページ） */
export const RETAIL_DBVIEW_URL = `https://www.e-stat.go.jp/dbview?sid=${RETAIL_STATS_DATA_ID}`;

/** 統計局「小売物価統計調査（動向編）調査結果」のページ（銘柄の資料の一覧） */
export const RETAIL_RESULT_PAGE_URL = "https://www.stat.go.jp/data/kouri/doukou/3.html";

/** これまでの調査品目及び基本銘柄の新旧対照表（年ごとのシート） */
export const RETAIL_BRAND_CHANGES_URL =
  "https://www.stat.go.jp/data/kouri/doukou/zuhyou/shinkyu.xlsx";

/** 結果ページの「毎月の調査品目及び基本銘柄」へのリンクから、最新の月のファイルを選ぶ */
export function latestItemListUrl(html: string): string | null {
  let best: { ym: number; path: string } | null = null;
  for (const match of html.matchAll(/href="([^"]*zuhyou\/(\d{6})\.xlsx?)"/g)) {
    const ym = Number(match[2]);
    if (!best || ym > best.ym) best = { ym, path: match[1] };
  }
  if (!best) return null;
  return new URL(best.path, RETAIL_RESULT_PAGE_URL).toString();
}
