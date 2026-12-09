/** 内閣府「景気動向指数」の公開場所 */
export const DI_BASE = "https://www.esri.cao.go.jp/jp/stat/di/";
export const DI_PAGE_URL = `${DI_BASE}di.html`;

/**
 * 景気動向指数の Excel は、発表のたびに頭の4けた（例: 1207ci.xlsx）が変わる。
 * 公開ページの HTML から、いま載っているファイルの頭の4けたを読む（見つからなければ null）。
 */
export function findCiPrefix(html: string): string | null {
  const prefixes = [...html.matchAll(/href="(?:[^"]*\/)?(\d{4})ci\.xlsx"/g)].map((match) => match[1]);
  if (prefixes.length === 0) return null;
  return prefixes.sort().at(-1) ?? null;
}
