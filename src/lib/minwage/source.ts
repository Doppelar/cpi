/** 厚生労働省「地域別最低賃金の全国一覧」 */
export const MINWAGE_PAGE_URL =
  "https://www.mhlw.go.jp/stf/seisakunitsuite/bunya/koyou_roudou/roudoukijun/minimumichiran/";

/** 一覧ページから「平成14年度から…までの地域別最低賃金改定状況」の Excel の URL を探す */
export function findHistoryXlsx(html: string): string | null {
  for (const match of html.matchAll(/<a[^>]*href="([^"]+\.xlsx)"[^>]*>([^<]*)/g)) {
    if (match[2].includes("改定状況")) {
      return new URL(match[1], "https://www.mhlw.go.jp").toString();
    }
  }
  return null;
}
