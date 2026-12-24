/** 公開URL（検索エンジン向けのサイトマップ・正規URLに使う）。 */
export const SITE_URL = "https://cpi-phi.vercel.app";

/** 検索結果に出したい公開ページ。 */
export const PUBLIC_PAGES = [
  { path: "/", priority: 1 },
  { path: "/tokyo", priority: 0.9 },
  { path: "/keiki", priority: 0.9 },
  { path: "/kakei", priority: 0.9 },
  { path: "/kouri", priority: 0.8 },
  { path: "/genzei", priority: 0.8 },
  { path: "/chingin", priority: 0.9 },
  { path: "/chingin/bukka", priority: 0.9 },
  { path: "/saiteichingin", priority: 0.8 },
  { path: "/koyou", priority: 0.8 },
  { path: "/gdp", priority: 0.8 },
  { path: "/kinyu", priority: 0.8 },
  { path: "/hikaku", priority: 0.7 },
  { path: "/tedori", priority: 0.7 },
  { path: "/about", priority: 0.8 },
  { path: "/voices", priority: 0.6 },
  { path: "/interview", priority: 0.5 },
  { path: "/feedback", priority: 0.4 },
] as const;
